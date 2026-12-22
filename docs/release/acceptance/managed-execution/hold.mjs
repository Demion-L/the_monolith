// Holds the State Keeper lock of a disposable repository until killed. usage: node hold.mjs <dist> <lockPath>
const [dist, lock] = process.argv.slice(2);
const { acquireLock } = await import(dist + '/coordinatorium/lock.js');
await acquireLock(lock);
process.stdout.write('held\n');
setInterval(() => {}, 1000);
