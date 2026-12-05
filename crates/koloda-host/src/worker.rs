//! The worker threads both native hosts queue calls on: one thread per context, which runs its jobs one at a time in
//! the order they were sent. Each host wraps a job's result in its binding's promise or future.

use std::sync::mpsc::{self, Sender};
use std::thread;

pub type Job<C> = Box<dyn FnOnce(&C) + Send>;

/// Starts a thread named `name` that owns `context` and runs each job sent to it; it ends when every sender is gone.
pub fn spawn<C: Send + 'static>(name: &str, context: C) -> std::io::Result<Sender<Job<C>>> {
    let (jobs, queue) = mpsc::channel::<Job<C>>();
    thread::Builder::new().name(name.to_string()).spawn(move || {
        for job in queue {
            job(&context);
        }
    })?;
    Ok(jobs)
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use super::*;

    #[test]
    fn jobs_run_in_the_order_they_were_sent_on_the_named_thread() {
        let jobs = spawn("koloda-test-worker", ()).unwrap();
        let (done, results) = mpsc::channel();
        for n in 0..3 {
            let done = done.clone();
            jobs.send(Box::new(move |_: &()| {
                done.send((n, thread::current().name().map(str::to_string))).unwrap();
            }))
            .unwrap();
        }

        let ran: Vec<_> = results.iter().take(3).collect();

        let name = Some("koloda-test-worker".to_string());
        assert_eq!(ran, [(0, name.clone()), (1, name.clone()), (2, name)]);
    }
}
