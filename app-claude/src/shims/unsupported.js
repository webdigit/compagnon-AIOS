// Modules Node sans équivalent dans l'app Claude (sqlite, flux, http) : toute utilisation échoue clairement.
const refuse = name => () => { throw Error(`${name} n'est pas disponible dans l'app Claude.`); };
export const DatabaseSync = function () { refuse('node:sqlite')(); };
export const createWriteStream = refuse('createWriteStream');
export const Readable = { fromWeb: refuse('Readable.fromWeb') };
export const pipeline = refuse('pipeline');
export default {};
