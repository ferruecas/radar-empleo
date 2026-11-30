const sqlite3 = require("C:/Users/Fernando/n8n/node_modules/sqlite3");
const db = new sqlite3.Database("C:/Users/Fernando/.n8n/database.sqlite");
db.serialize(() => {
  db.all("select name from sqlite_master where type='table'", (e, rows) => {
    console.log("TABLES:", rows.map(r=>r.name).join(", "));
    db.all("select name, sql from sqlite_master where type='table' and (sql like '%workflow%')", (e2, r2) => {
      for (const t of r2) console.log("\n--", t.name, "--\n", (t.sql||"").slice(0,500));
    });
  });
});
