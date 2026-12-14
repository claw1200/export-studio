//! Track analysis, waveform scans and cue placement run on their own thread pool rather than
//! Node's, whose few threads also answer every library call: a long batch must never hold up
//! loading a track.

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};

use napi::{Env, Error, JsObject, Result, Status, Task};
use napi_derive::napi;
use rayon::{ThreadPool, ThreadPoolBuilder};

static RAISE_PRIORITY: AtomicBool = AtomicBool::new(false);
static POOL: Mutex<Option<(bool, ThreadPool)>> = Mutex::new(None);

/// Runs analysis at normal priority, so it takes CPU from playback and other apps instead of
/// yielding to them. Work already started keeps the priority it started with.
#[napi]
pub fn set_analysis_raise_priority(on: bool) {
    RAISE_PRIORITY.store(on, Ordering::Relaxed);
}

/// Computes `task` on the analysis pool and settles the returned promise with its result.
pub fn spawn_analysis<T: Task + 'static>(env: Env, mut task: T) -> Result<JsObject> {
    let (deferred, promise) = env.create_deferred()?;
    let job = move || match catch_unwind(AssertUnwindSafe(|| task.compute())) {
        Ok(Ok(output)) => deferred.resolve(move |env| {
            let mut task = task;
            task.resolve(env, output)
        }),
        Ok(Err(error)) => deferred.reject(error),
        Err(_) => deferred.reject(Error::new(Status::GenericFailure, "The analyser crashed")),
    };
    let raise_priority = RAISE_PRIORITY.load(Ordering::Relaxed);
    let mut pool = POOL.lock().unwrap_or_else(PoisonError::into_inner);
    let built_at_this_priority = matches!(&*pool, Some((raised, _)) if *raised == raise_priority);
    if !built_at_this_priority {
        *pool = Some((raise_priority, build_pool(raise_priority)?));
    }
    if let Some((_, pool)) = &*pool {
        pool.spawn(job);
    }
    Ok(promise)
}

/// One thread per core. Rayon work started inside a job stays on this pool, at its priority.
fn build_pool(raise_priority: bool) -> Result<ThreadPool> {
    ThreadPoolBuilder::new()
        .thread_name(|i| format!("es-analyse-{i}"))
        .start_handler(move |_| set_thread_priority(raise_priority))
        .build()
        .map_err(|e| Error::new(Status::GenericFailure, e.to_string()))
}

/// Utility rather than background QoS: background keeps Apple silicon to its efficiency cores.
#[cfg(target_os = "macos")]
fn set_thread_priority(raise_priority: bool) {
    use libc::qos_class_t::{QOS_CLASS_USER_INITIATED, QOS_CLASS_UTILITY};
    let class = if raise_priority { QOS_CLASS_USER_INITIATED } else { QOS_CLASS_UTILITY };
    unsafe { libc::pthread_set_qos_class_self_np(class, 0) };
}

#[cfg(target_os = "linux")]
fn set_thread_priority(raise_priority: bool) {
    const BELOW_NORMAL_NICE: libc::c_int = 10;
    if !raise_priority {
        unsafe { libc::setpriority(libc::PRIO_PROCESS, libc::gettid() as libc::id_t, BELOW_NORMAL_NICE) };
    }
}

#[cfg(windows)]
fn set_thread_priority(raise_priority: bool) {
    const THREAD_PRIORITY_BELOW_NORMAL: i32 = -1;
    extern "system" {
        fn GetCurrentThread() -> *mut std::ffi::c_void;
        fn SetThreadPriority(thread: *mut std::ffi::c_void, priority: i32) -> i32;
    }
    if !raise_priority {
        unsafe { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL) };
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
fn set_thread_priority(_raise_priority: bool) {}
