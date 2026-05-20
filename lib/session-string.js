const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function packAuth(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir);
  const data = {};
  for (const f of files) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) {
      data[f] = fs.readFileSync(p, "utf-8");
    }
  }
  const json = JSON.stringify(data);
  const gz = zlib.gzipSync(json);
  return "MAYOR~" + gz.toString("base64");
}

function unpackAuth(sessionString, dir) {
  if (!sessionString || !sessionString.startsWith("MAYOR~")) return false;
  try {
    const b64 = sessionString.slice(6);
    const gz = Buffer.from(b64, "base64");
    const json = zlib.gunzipSync(gz).toString("utf-8");
    const data = JSON.parse(json);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    for (const [name, content] of Object.entries(data)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    return true;
  } catch (e) {
    console.log("⚠️  Failed to unpack session:", e.message);
    return false;
  }
}

module.exports = { packAuth, unpackAuth };
