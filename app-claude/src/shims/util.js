const custom = Symbol.for('nodejs.util.promisify.custom');
export function promisify(fn) {
  if (fn[custom]) return fn[custom];
  return (...args) => new Promise((resolve, reject) => fn(...args, (error, value) => error ? reject(error) : resolve(value)));
}
promisify.custom = custom;
export default { promisify };
