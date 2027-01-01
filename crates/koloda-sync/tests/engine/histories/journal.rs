//! What the users did, by the merge's own order, and whether the space ended with it.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};

use koloda::app::db::Database;

use super::compare::stamps;
use super::writes::{write, Rng};

/// The column each field group shows its value in. A card's memory is left out: a replay under another algorithm
/// changes it with no user write.
const COLUMNS: [(&str, &str, &str); 17] = [
    ("algorithms", "title", "title"),
    ("algorithms", "notes", "notes"),
    ("algorithms", "content", "content"),
    ("templates", "title", "title"),
    ("templates", "notes", "notes"),
    ("templates", "structure", "content"),
    ("decks", "title", "title"),
    ("decks", "notes", "notes"),
    ("decks", "description", "description"),
    ("decks", "algorithm", "algorithm_id"),
    ("decks", "template", "template_id"),
    ("decks", "parent", "parent_id"),
    ("entries", "content", "content"),
    ("entries", "tags", "tags"),
    ("cards", "scheduling", "reps"),
    ("cards", "reset", "''"),
    ("cards", "suspended", "is_suspended"),
];
const NO_COLUMN: &str = "no column";

/// One register, origin, or tombstone.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Stamped {
    kind: String,
    id: String,
    group: String,
    hlc: i64,
    device: String,
    /// The group's value; for an entry's create its template, and for a tombstone the successor.
    value: String,
    /// The row this one dies with: an entry's deck, a card's entry, a review's card.
    parent: String,
}

impl Stamped {
    fn key(&self) -> (&str, &str, &str) {
        (&self.kind, &self.id, &self.group)
    }

    fn stamp(&self) -> (i64, &str) {
        (self.hlc, &self.device)
    }
}

fn stamped(db: &Database) -> BTreeSet<Stamped> {
    let values: String = COLUMNS
        .iter()
        .map(|(kind, group, column)| {
            format!(
                "WHEN kind = '{kind}' AND group_name = '{group}'
                 THEN (SELECT COALESCE(CAST({column} AS TEXT), 'none') FROM {kind} WHERE {kind}.id = s.id) "
            )
        })
        .collect();
    let sql = format!(
        "SELECT kind, id, group_name, hlc, hex(stamp_device),
            CASE {values}
                WHEN kind = 'settings.learning' THEN
                    (SELECT COALESCE(CAST(json_extract(content, '$.' || s.group_name) AS TEXT), 'none')
                     FROM settings WHERE name = 'learning')
                ELSE '{NO_COLUMN}'
            END, ''
         FROM sync_stamps s WHERE synthetic = 0
         UNION ALL
         SELECT kind, id, group_name, hlc, hex(stamp_device),
            CASE kind WHEN 'entries' THEN (SELECT template_id FROM entries WHERE entries.id = o.id) END,
            CASE kind
                WHEN 'entries' THEN (SELECT deck_id FROM entries WHERE entries.id = o.id)
                WHEN 'cards' THEN (SELECT entry_id FROM cards WHERE cards.id = o.id)
                WHEN 'reviews' THEN (SELECT card_id FROM reviews WHERE reviews.id = o.id)
            END
         FROM sync_origins o
         UNION ALL
         SELECT kind, id, 'dead', hlc, hex(stamp_device), successor, '' FROM sync_tombstones"
    );
    db.with_conn(|conn| {
        Ok(conn
            .prepare(&sql)?
            .query_map([], |row| {
                Ok(Stamped {
                    kind: row.get(0)?,
                    id: row.get(1)?,
                    group: row.get(2)?,
                    hlc: row.get(3)?,
                    device: row.get(4)?,
                    value: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
                    parent: row.get::<_, Option<String>>(6)?.unwrap_or_default(),
                })
            })?
            .collect::<Result<BTreeSet<_>, _>>()?)
    })
    .expect("the stamps read")
}

/// Everything a product write stamped, on any device.
#[derive(Clone, Default)]
pub struct Journal(Arc<Mutex<Vec<Stamped>>>);

impl Journal {
    /// Records what `db` holds already, as the writes that made it.
    pub fn record_all(&self, db: &Database) {
        self.0.lock().expect("journal").extend(stamped(db));
    }

    /// Runs one random product write and records what it stamped.
    pub fn write(&self, db: &Database, rng: &mut Rng, name: &str) -> Option<String> {
        let before = stamped(db);
        let done = write(db, rng, name);
        self.0
            .lock()
            .expect("journal")
            .extend(stamped(db).into_iter().filter(|row| !before.contains(row)));
        done
    }

    /// What `space` lost: the latest write of a group whose value it does not hold, or a row that is nowhere. A write
    /// that a delete or a reset took away, or that points at something deleted, is not lost. A deleted row must stay
    /// gone.
    pub fn lost_writes(&self, space: &Database) -> Vec<String> {
        let journal = self.0.lock().expect("journal");
        let deaths = Deaths::of(&journal);
        let mut latest: BTreeMap<(&str, &str, &str), &Stamped> = BTreeMap::new();
        for row in journal.iter().filter(|row| row.group != "dead") {
            assert_ne!(
                row.value, NO_COLUMN,
                "{} {} has no entry in COLUMNS",
                row.kind, row.group
            );
            let held = latest.entry(row.key()).or_insert(row);
            if row.stamp() > held.stamp() {
                *held = row;
            }
        }
        let stored = stamped(space);
        let stored: BTreeMap<(&str, &str, &str), &Stamped> = stored.iter().map(|row| (row.key(), row)).collect();
        let revived = stored
            .values()
            .filter(|row| row.group != "dead" && deaths.dead.contains(row.id.as_str()))
            .map(|row| format!("deleted, but in the space: {row:?}"));
        latest
            .into_iter()
            .filter(|(_, row)| !deaths.took(row))
            .filter_map(|(key, row)| {
                let Some(held) = stored.get(&key) else {
                    let left = stamps(space, &format!("{}/{}", row.kind, row.id));
                    return Some(format!("lost: {row:?} is nowhere\n    in the space: {left}"));
                };
                // WHY: a create, a review, and a reset hold no value that a later write could replace.
                let is_kept = held.stamp() == row.stamp()
                    || held.value == row.value
                    || ["create", "row", "reset"].contains(&row.group.as_str());
                (!is_kept).then(|| format!("lost: {row:?} gave way to {held:?}"))
            })
            .chain(revived)
            .collect()
    }
}

/// What the users deleted or reset.
struct Deaths<'a> {
    dead: BTreeSet<&'a str>,
    parents: BTreeMap<&'a str, &'a str>,
    templates: BTreeMap<&'a str, &'a str>,
    resets: BTreeMap<&'a str, (i64, &'a str)>,
}

impl<'a> Deaths<'a> {
    fn of(journal: &'a [Stamped]) -> Deaths<'a> {
        let mut deaths = Deaths {
            dead: BTreeSet::new(),
            parents: BTreeMap::new(),
            templates: BTreeMap::new(),
            resets: BTreeMap::new(),
        };
        for row in journal {
            let id = row.id.as_str();
            if row.group == "dead" {
                deaths.dead.insert(id);
            }
            if !row.parent.is_empty() {
                deaths.parents.insert(id, &row.parent);
            }
            if row.kind == "entries" && row.group == "create" {
                deaths.templates.insert(id, &row.value);
            }
            if row.group == "reset" {
                let latest = deaths.resets.entry(id).or_insert(row.stamp());
                *latest = (*latest).max(row.stamp());
            }
        }
        deaths
    }

    fn is_gone(&self, id: &str) -> bool {
        self.dead.contains(id)
            || self
                .templates
                .get(id)
                .is_some_and(|template| self.dead.contains(template))
            || self.parents.get(id).is_some_and(|parent| self.is_gone(parent))
    }

    fn took(&self, row: &Stamped) -> bool {
        self.is_gone(&row.id)
            || self.dead.contains(row.value.as_str())
            || (row.kind == "reviews"
                && self
                    .resets
                    .get(row.parent.as_str())
                    .is_some_and(|reset| *reset >= row.stamp()))
    }
}
