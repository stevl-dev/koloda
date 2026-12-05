//! The phone's event sink for the shared sync host (`koloda_host::sync`), and the budget of a background run.

use std::pin::pin;
use std::sync::Mutex;
use std::time::Duration;

use koloda_host::sync::EventWire;
use koloda_sync::runner::{Budget, Event, EventSink};
use tokio::sync::Notify;

// WHY: well inside the ten minutes Android gives a background worker, and small enough that a run on mobile data
// stays cheap; what is left waits for the next run or for the app.
pub const BACKGROUND_BUDGET: Budget = Budget {
    wall: Duration::from_secs(60),
    body_bytes: 16 * 1024 * 1024,
};

// WHY: events wait here until JS takes them (`KolodaMobile::sync_events`); they do not cross as a callback JS
// implements. UniFFI keeps one process-wide vtable per callback interface, and the Kotlin bindings the vault needs
// register theirs for every interface in this crate when they load, so such a callback would reach Kotlin instead.
#[derive(Default)]
pub struct EventQueue {
    events: Mutex<Vec<String>>,
    arrived: Notify,
}

impl EventQueue {
    pub async fn take(&self) -> Vec<String> {
        loop {
            let mut arrived = pin!(self.arrived.notified());
            arrived.as_mut().enable();
            let events = std::mem::take(&mut *self.events.lock().unwrap_or_else(|poisoned| poisoned.into_inner()));
            if !events.is_empty() {
                return events;
            }
            arrived.await;
        }
    }
}

impl EventSink for EventQueue {
    fn send(&self, event: Event) {
        // WHY: the wire types serialize to JSON objects with string keys, which cannot fail.
        if let Ok(json) = serde_json::to_string(&EventWire::from(event)) {
            self.events
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .push(json);
            // WHY: wakes every waiter, not one. A JS reload leaves the old runtime's take pending, never polled again;
            // woken alone, it would keep the live runtime's take asleep.
            self.arrived.notify_waiters();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::future::Future;
    use std::task::{Context, Poll, Waker};

    fn poll_once<F: Future>(future: std::pin::Pin<&mut F>) -> Poll<F::Output> {
        future.poll(&mut Context::from_waker(Waker::noop()))
    }

    #[tokio::test]
    async fn an_engine_event_waits_as_json_until_it_is_taken() {
        let queue = EventQueue::default();

        queue.send(Event::AttachmentsFetched {
            ids: vec!["ab".to_string()],
        });

        assert_eq!(queue.take().await, [r#"{"type":"attachmentsFetched","ids":["ab"]}"#]);
    }

    #[test]
    fn a_take_left_by_a_reloaded_runtime_does_not_keep_events_from_the_live_one() {
        let queue = EventQueue::default();
        // The old runtime's take waits and is never polled again; the live one waits after it.
        let mut gone = pin!(queue.take());
        let mut live = pin!(queue.take());
        assert!(poll_once(gone.as_mut()).is_pending());
        assert!(poll_once(live.as_mut()).is_pending());

        queue.send(Event::Error("offline".to_string()));

        assert_eq!(
            poll_once(live.as_mut()),
            Poll::Ready(vec![r#"{"type":"error","message":"offline"}"#.to_string()])
        );
    }
}
