use parking_lot::RwLock;
fn main() {
    let mut memory = [0u64; 4]; // pretend this is our file
    let ptr = memory.as_mut_ptr();
    let lock: &RwLock<()> = unsafe { &*ptr.add(3).cast() };

    let show = || unsafe { ptr.add(3).read_volatile() };
    println!("unlocked:  {}", show());
    let a = lock.read();
    println!("1 reader:  {}", show());
    let b = lock.read();
    println!("2 readers: {}", show());
    drop((a, b));
    println!("unlocked:  {}", show());
}
