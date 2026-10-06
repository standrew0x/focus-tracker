use focus_tracker::{platform, tracker::Tracker};
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let seconds = args
        .windows(2)
        .find(|a| a[0] == "--seconds")
        .and_then(|a| a[1].parse::<u64>().ok())
        .unwrap_or(20)
        .min(3600);
    let threshold = args
        .windows(2)
        .find(|a| a[0] == "--idle-seconds")
        .and_then(|a| a[1].parse::<i64>().ok())
        .unwrap_or(300)
        * 1000;
    let mut tracker = Tracker::default();
    let mut total = 0;
    for _ in 0..=seconds {
        let o = platform::sample(false);
        println!("{}", serde_json::to_string(&o).unwrap());
        for s in tracker.tick(o, threshold) {
            total += s.duration();
            println!("INTERVAL {}", serde_json::to_string(&s).unwrap());
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    println!("OBSERVED_MS {total}");
}
