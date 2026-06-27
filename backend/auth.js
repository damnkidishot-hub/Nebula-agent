// Local authentication: registration, login, and JWT verification middleware.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const store = require('./store');

// Per-install secret. Persisted via the SQLite data dir is overkill; derive from machine + random file.
const SECRET = process.env.NEBULA_SECRET || crypto.randomBytes(32).toString('hex');

function register(username, password, displayName) {
  if (!username || !password) throw new Error('Username and password required');
  if (store.getUserByName(username)) throw new Error('Username already taken');
  const hash = bcrypt.hashSync(password, 10);
  const user = store.createUser(username, displayName, hash);
  return { token: sign(user), user: safe(user) };
}

function login(username, password) {
  const user = store.getUserByName(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    throw new Error('Invalid credentials');
  }
  return { token: sign(user), user: safe(user) };
}

function sign(user) {
  return jwt.sign({ uid: user.id }, SECRET, { expiresIn: '30d' });
}

function safe(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    avatar: user.avatar,
    theme: user.theme
  };
}

function middleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = store.getUserById(payload.uid);
    if (!req.user) return res.status(401).json({ error: 'User not found' });
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

module.exports = { register, login, middleware, safe };
