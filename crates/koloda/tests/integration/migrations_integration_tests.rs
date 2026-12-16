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
