//! Whether two files hold the same product rows.

use std::collections::{BTreeMap, BTreeSet};

use koloda::app::db::Database;
use rusqlite::types::Value;

type Columns = Vec<(String, String)>;

/// Every synced row, as `table/id`.
fn rows(db: &Database) -> BTreeMap<String, Columns> {
    let mut rows = BTreeMap::new();
    db.with_conn(|conn| {
        for table in [
            "algorithms",
            "algorithm_revisions",
            "templates",
            "decks",
            "entries",
            "cards",
            "reviews",
        ] {
            let mut statement = conn.prepare(&format!("SELECT * FROM {table}"))?;
            let names: Vec<String> = statement.column_names().iter().map(ToString::to_string).collect();
            let mut found = statement.query([])?;
            while let Some(row) = found.next()? {
                let id: String = row.get("id")?;
                let columns = names
                    .iter()
                    .map(|name| Ok((name.clone(), format!("{:?}", row.get::<_, Value>(name.as_str())?))))
                    .collect::<Result<Columns, rusqlite::Error>>()?;
                rows.insert(format!("{table}/{id}"), columns);
            }
        }
        let learning: String = conn.query_row("SELECT content FROM settings WHERE name = 'learning'", [], |row| {
            row.get(0)
        })?;
        // WHY: parsed and printed again, since the order of a JSON object's keys is not part of the settings.
        let learning: serde_json::Value = serde_json::from_str(&learning)?;
        rows.insert(
            "settings.learning/learning".to_string(),
            vec![("content".to_string(), learning.to_string())],
        );
        Ok(())
    })
    .expect("the rows read");
    rows
}

/// The stamps a row carries, each as `time/device` and with the push that brought it, `sender#seq`.
pub fn stamps(db: &Database, key: &str) -> String {
    let (kind, id) = key.split_once('/').expect("a kind and an id");
    let found: Vec<String> = db
        .with_conn(|conn| {
            Ok(conn
                .prepare(
                    "SELECT group_name || iif(synthetic, ' synthetic', '') || ' at ' || hlc || '/' || substr(hex(stamp_device), 25)
                        || ' in ' || substr(hex(sender), 25) || '#' || sender_seq
                     FROM (SELECT group_name, synthetic, hlc, stamp_device, sender, sender_seq FROM sync_stamps
                           WHERE kind = ?1 AND id = ?2
                           UNION ALL
                           SELECT group_name, 0, hlc, stamp_device, sender, sender_seq FROM sync_origins
                           WHERE kind = ?1 AND id = ?2
                           UNION ALL
                           SELECT 'dead', 0, hlc, stamp_device, sender, sender_seq FROM sync_tombstones
                           WHERE kind = ?1 AND id = ?2)",
                )?
                .query_map([kind, id], |row| row.get(0))?
                .collect::<Result<_, _>>()?)
        })
        .expect("the stamps read");
    if found.is_empty() {
        "nothing".to_string()
    } else {
        found.join("; ")
    }
}

/// How `device` differs from `space`, a device that joined last and so holds what the space holds.
pub fn differences(name: &str, space: &Database, device: &Database) -> Vec<String> {
    let (expected, held) = (rows(space), rows(device));
    let keys: BTreeSet<&String> = expected.keys().chain(held.keys()).collect();
    keys.into_iter()
        .filter_map(|key| {
            let text = match (expected.get(key), held.get(key)) {
                (Some(expected), Some(held)) if expected == held => return None,
                (Some(expected), Some(held)) => expected
                    .iter()
                    .zip(held)
                    .filter(|(expected, held)| expected != held)
                    .map(|((column, expected), (_, held))| format!("{column} is {held}, not {expected}"))
                    .collect::<Vec<_>>()
                    .join(", "),
                (Some(_), None) => "missing".to_string(),
                (None, _) => "should be gone".to_string(),
            };
            Some(format!(
                "{name}: {key}: {text}\n    in the space: {}\n    on the device: {}",
                stamps(space, key),
                stamps(device, key)
            ))
        })
        .collect()
}
