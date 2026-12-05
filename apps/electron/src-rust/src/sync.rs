//! The desktop's event sink for the shared sync host (`koloda_host::sync`): it calls the renderer's listener.

use koloda_host::sync::EventWire;
use koloda_sync::runner::{Event, EventSink};
use napi::threadsafe_function::{ErrorStrategy, ThreadsafeFunction, ThreadsafeFunctionCallMode};

pub type EventCallback = ThreadsafeFunction<serde_json::Value, ErrorStrategy::Fatal>;

pub struct JsSink(pub EventCallback);

impl EventSink for JsSink {
    fn send(&self, event: Event) {
        // WHY: the wire types serialize to JSON objects with string keys, which cannot fail.
        if let Ok(value) = serde_json::to_value(EventWire::from(event)) {
            self.0.call(value, ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}
