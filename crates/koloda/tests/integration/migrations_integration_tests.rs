use koloda::app::db::Database;
use koloda::domain::templates::TemplateContent;
use koloda::migrations::runner;
use refinery::Target;
use rusqlite::{params, Connection};

/// A database migrated up to and including `version`, for writing rows in an older shape.
fn database_at(version: u32) -> Connection {
    let mut conn = Connection::open_in_memory().expect("the database opens");
    conn.pragma_update(None, "foreign_keys", "ON")
        .expect("foreign keys turn on");
    runner()
        .set_target(Target::Version(version))
        .run(&mut conn)
        .expect("the older migrations run");
    conn
}

fn migrate(mut conn: Connection) -> Database {
    runner().run(&mut conn).expect("the newer migrations run");
    Database::new(conn)
}

fn stored_content(db: &Database, id: &str) -> TemplateContent {
    db.with_conn(|conn| {
        let content: String = conn.query_row("SELECT content FROM templates WHERE id = ?1", [id], |row| row.get(0))?;
        Ok(serde_json::from_str(&content)?)
    })
    .expect("the template reads")
}

const OLD_CONTENT: &str = r#"{"fields":[{"id":"01900000-0000-7000-8000-000000000001","title":"Front","type":"text","isRequired":true},{"id":"01900000-0000-7000-8000-000000000002","title":"Back","type":"text","isRequired":false}],"layout":[{"field":"01900000-0000-7000-8000-000000000001","operation":"display"},{"field":"01900000-0000-7000-8000-000000000002","operation":"reveal"}]}"#;

#[test]
fn template_layouts_migration_makes_the_old_layout_the_first() {
    let conn = database_at(24);
    for (id, created_at) in [
        ("01900000-0000-7000-8000-000000000011", 1),
        ("01a08376-dc00-7003-8000-000000000300", 2),
    ] {
        conn.execute(
            "INSERT INTO templates (id, title, content, created_at) VALUES (?1, 'Basic', ?2, ?3)",
            params![id, OLD_CONTENT, created_at],
        )
        .expect("the template inserts");
    }

    let db = migrate(conn);

    let content = stored_content(&db, "01900000-0000-7000-8000-000000000011");
    assert_eq!(content.layouts.len(), 1);
    let layout = &content.layouts[0];
    assert_eq!(layout.title, "Card 1");
    let fields: Vec<_> = layout
        .items
        .iter()
        .map(|item| (item.field.as_str(), item.operation.as_str()))
        .collect();
    assert_eq!(
        fields,
        vec![
            ("01900000-0000-7000-8000-000000000001", "display"),
            ("01900000-0000-7000-8000-000000000002", "reveal"),
        ]
    );
    let id = uuid::Uuid::parse_str(&layout.id).expect("the minted layout id is a UUID");
    assert_eq!(id.get_version_num(), 4);
    assert_eq!(content.fields.len(), 2);

    let seed = stored_content(&db, "01a08376-dc00-7003-8000-000000000300");
    assert_eq!(
        seed.layouts[0].id, "01a08376-dc00-7009-8000-000000000900",
        "the seed template takes the seed layout id"
    );
}

#[test]
fn template_layouts_migration_titles_the_layout_in_the_interface_language() {
    let conn = database_at(24);
    conn.execute(
        "INSERT INTO settings (name, content, created_at) VALUES ('interface', '{\"language\":\"ru\"}', 1)",
        [],
    )
    .expect("the interface settings insert");
    conn.execute(
        "INSERT INTO templates (id, title, content, created_at) VALUES ('01900000-0000-7000-8000-000000000011', 'Basic', ?1, 1)",
        [OLD_CONTENT],
    )
    .expect("the template inserts");

    let db = migrate(conn);

    assert_eq!(
        stored_content(&db, "01900000-0000-7000-8000-000000000011").layouts[0].title,
        "Карточка 1"
    );
}

#[test]
fn template_layouts_migration_leaves_the_file_in_no_space() {
    let conn = database_at(24);
    conn.execute(
        "INSERT INTO sync_state (id, device_id, last_hlc, next_sender_seq) VALUES (1, x'01', 5, 7)",
        [],
    )
    .expect("the sync state inserts");

    let db = migrate(conn);

    let rows: i64 = db
        .with_conn(|conn| Ok(conn.query_row("SELECT COUNT(*) FROM sync_state", [], |row| row.get(0))?))
        .expect("the sync state reads");
    assert_eq!(rows, 0);
}

const LAYOUTS_CONTENT: &str = r#"{"fields":[{"id":"01900000-0000-7000-8000-000000000001","title":"Front","type":"text","isRequired":true},{"id":"01900000-0000-7000-8000-000000000002","title":"Back","type":"text","isRequired":false}],"layouts":[{"id":"01900000-0000-7000-8000-0000000000a1","title":"Card 1","items":[{"field":"01900000-0000-7000-8000-000000000001","operation":"display"},{"field":"01900000-0000-7000-8000-000000000002","operation":"reveal"}]},{"id":"01900000-0000-7000-8000-0000000000a2","title":"Card 2","items":[{"field":"01900000-0000-7000-8000-000000000002","operation":"display"}]}]}"#;
const CARD_CONTENT: &str = r#"{"01900000-0000-7000-8000-000000000001":{"text":"hola"},"01900000-0000-7000-8000-000000000002":{"text":"hello"}}"#;
const CARD: &str = "01900000-0000-7000-8000-0000000000c1";

/// A V25 database holding one graded card with two reviews, on a two-layout template.
fn graded_card_at_v25() -> Connection {
    let conn = database_at(25);
    conn.execute_batch(&format!(
        r#"
        INSERT INTO algorithms (id, title, content, created_at)
            VALUES ('01900000-0000-7000-8000-0000000000b1', 'FSRS', '{{}}', 1);
        INSERT INTO templates (id, title, content, created_at)
            VALUES ('01900000-0000-7000-8000-000000000011', 'Basic', '{LAYOUTS_CONTENT}', 1);
        INSERT INTO decks (id, title, algorithm_id, template_id, created_at)
            VALUES ('01900000-0000-7000-8000-0000000000d1', 'Spanish', '01900000-0000-7000-8000-0000000000b1',
                '01900000-0000-7000-8000-000000000011', 1);
        INSERT INTO cards (id, deck_id, template_id, content, state, due_at, stability, reps, last_reviewed_at,
                created_at, updated_at)
            VALUES ('{CARD}', '01900000-0000-7000-8000-0000000000d1', '01900000-0000-7000-8000-000000000011',
                '{CARD_CONTENT}', 2, 1900000000000, 5.5, 2, 1800000000000, 1700000000000, 1750000000000);
        INSERT INTO reviews (id, card_id, rating, due_at, reviewed_at, created_at)
            VALUES ('01900000-0000-7000-8000-0000000000e1', '{CARD}', 3, 1800000000000, 1700000000001, 1700000000001),
                ('01900000-0000-7000-8000-0000000000e2', '{CARD}', 3, 1900000000000, 1800000000000, 1800000000000);
        "#
    ))
    .expect("the V25 rows insert");
    conn
}

#[test]
fn entries_migration_puts_each_card_on_an_entry_holding_its_content() {
    let db = migrate(graded_card_at_v25());

    let entry: (String, String, String, String, i64, Option<i64>) = db
        .with_conn(|conn| {
            Ok(conn.query_row(
                "SELECT id, deck_id, template_id, content, created_at, updated_at FROM entries",
                [],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                    ))
                },
            )?)
        })
        .expect("the one entry reads");
    assert_eq!(
        entry,
        (
            CARD.to_string(),
            "01900000-0000-7000-8000-0000000000d1".to_string(),
            "01900000-0000-7000-8000-000000000011".to_string(),
            CARD_CONTENT.to_string(),
            1_700_000_000_000,
            Some(1_750_000_000_000),
        ),
        "the entry takes the card's id, deck, template, content, and timestamps"
    );

    let card: (String, String, String, i64, i64, f64, i64, i64, i64) = db
        .with_conn(|conn| {
            Ok(conn.query_row(
                r#"
                SELECT entry_id, deck_id, layout_id, state, due_at, stability, reps, last_reviewed_at, created_at
                FROM cards WHERE id = ?1
                "#,
                [CARD],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                        row.get(7)?,
                        row.get(8)?,
                    ))
                },
            )?)
        })
        .expect("the card reads");
    assert_eq!(
        card,
        (
            CARD.to_string(),
            "01900000-0000-7000-8000-0000000000d1".to_string(),
            "01900000-0000-7000-8000-0000000000a1".to_string(),
            2,
            1_900_000_000_000,
            5.5,
            2,
            1_800_000_000_000,
            1_700_000_000_000,
        ),
        "the card stays one card, on the first layout, with its scheduling"
    );
}

#[test]
fn entries_migration_keeps_every_review_and_its_foreign_key() {
    let db = migrate(graded_card_at_v25());

    db.with_conn(|conn| {
        let reviews: Vec<(String, String)> = conn
            .prepare("SELECT id, card_id FROM reviews ORDER BY id")?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<Result<_, _>>()?;
        assert_eq!(
            reviews,
            [
                ("01900000-0000-7000-8000-0000000000e1".to_string(), CARD.to_string()),
                ("01900000-0000-7000-8000-0000000000e2".to_string(), CARD.to_string()),
            ]
        );
        let violations: i64 = conn.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| row.get(0))?;
        assert_eq!(violations, 0, "every reference resolves");
        let orphan = conn.execute(
            "INSERT INTO reviews (id, card_id, due_at, reviewed_at, created_at) VALUES ('x', 'missing', 1, 1, 1)",
            [],
        );
        assert!(orphan.is_err(), "reviews still reference cards");
        Ok(())
    })
    .expect("the reviews read");
    let card = koloda::repo::cards::get_card(&db, CARD)
        .expect("the card reads through the app")
        .expect("the card exists");
    assert_eq!(card.content["01900000-0000-7000-8000-000000000001"].text, "hola");
}
