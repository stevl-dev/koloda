//! Writes the TS of the data commands to the directory given as the first argument (`bun run gen:host-types` passes
//! `libs/native-host/src/generated`): `HostCommands`, every type it reaches, and the `HOST_COMMANDS` list.
//! It also writes `OptimizationOutcome`, which the optimizer calls return outside the data commands.
//!
//! The types are what JS code holds, not the JSON on the wire: a timestamp is a `Date` (`ts(type = "Date")`), since
//! `toWire` sends any `Date` as epoch ms and `fromWire` revives the RFC 3339 string under `TIMESTAMP_FIELD_KEYS`.

use std::path::PathBuf;

use koloda::domain::optimizer::OptimizationOutcome;
use koloda_host::{host_command_list_ts, HostCommandsTs};
use ts_rs::{Config, TS};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = PathBuf::from(
        std::env::args()
            .nth(1)
            .ok_or("the output directory is the first argument")?,
    );
    // WHY: integers cross as JSON numbers; ts-rs maps `i64` and `u64` to `bigint` unless told otherwise.
    let config = Config::new().with_large_int("number").with_out_dir(&dir);
    HostCommandsTs::export_all(&config)?;
    OptimizationOutcome::export_all(&config)?;
    std::fs::write(dir.join("HostCommandList.ts"), host_command_list_ts())?;
    Ok(())
}
