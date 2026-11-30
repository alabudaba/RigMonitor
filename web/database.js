const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');

module.exports = function openDatabase(filename) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('secure_delete = ON');
    const directory = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(directory)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    db.transaction(() => {
      const version = db.pragma('user_version', { simple: true });
      if (version > files.length) throw new Error('Database requires a newer Fieldmeter server');
      files.slice(version).forEach((file, index) => {
        db.exec(fs.readFileSync(path.join(directory, file), 'utf8'));
        db.pragma('user_version = ' + (version + index + 1));
      });
    }).immediate();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
};
