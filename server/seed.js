import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, q, now, tx, UPLOAD_DIR, DATA_DIR } from './db.js';
import { CATEGORIES, CITIES, PROMPTS } from './data.js';
import { hashPassword } from './auth.js';
import { portraitSvg } from './avatar.js';

export function seedReference() {
  if (q.get('SELECT COUNT(*) c FROM categories').c > 0) return;
  tx(() => {
    CATEGORIES.forEach(([slug, name, emoji, hue, description, interests], i) => {
      const { lastInsertRowid: cid } = q.run('INSERT INTO categories (slug,name,emoji,hue,description,pos) VALUES (?,?,?,?,?,?)', slug, name, emoji, hue, description, i);
      for (const [n, e] of interests) q.run('INSERT OR IGNORE INTO interests (name,emoji,category_id) VALUES (?,?,?)', n, e, cid);
    });
  });
}

export function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || 'admin@ember.app').toLowerCase();
  if (q.get('SELECT id FROM users WHERE role = ?', 'admin')) return;
  let pw = process.env.ADMIN_PASSWORD;
  let generated = false;
  if (!pw) { pw = crypto.randomBytes(9).toString('base64url'); generated = true; }
  q.run(
    `INSERT INTO users (email,password_hash,name,birthdate,gender,city,lat,lng,bio,role,verified,created_at,last_seen)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    email, hashPassword(pw), 'Ember Team', '1990-01-01', 'other', 'London, United Kingdom', 51.5074, -0.1278,
    'Keeping Ember friendly and safe.', 'admin', 1, now(), now());
  console.log(`\n  Admin account created: ${email}${generated ? `  password: ${pw}   (generated — save it, shown once)` : ''}\n`);
  if (generated) fs.writeFileSync(path.join(DATA_DIR, 'ADMIN_CREDENTIALS.txt'), `${email}\n${pw}\n`, { mode: 0o600 });
}

const FIRST_W = ['Sofia', 'Amara', 'Lena', 'Maya', 'Chloe', 'Yuki', 'Isla', 'Nora', 'Zara', 'Elena', 'Priya', 'Camila', 'Hana', 'Freya', 'Leila', 'Mia', 'Anika', 'Rosa', 'Tess', 'Dina'];
const FIRST_M = ['Liam', 'Noah', 'Mateo', 'Omar', 'Kai', 'Lucas', 'Ethan', 'Arjun', 'Leo', 'Felix', 'Theo', 'Samir', 'Diego', 'Jonas', 'Ravi', 'Max', 'Idris', 'Ben', 'Hugo', 'Tariq'];
const FIRST_N = ['Alex', 'Sam', 'Robin', 'Jules'];
const JOBS = ['Product designer', 'Nurse', 'Software engineer', 'Architect', 'Chef', 'Photographer', 'Teacher', 'Marine biologist', 'Founder', 'Journalist', 'Physio', 'UX researcher', 'Musician', 'Lawyer', 'Data scientist', 'Florist', 'Pilot', 'Barista & illustrator'];
const BIOS = [
  'Weekend hiker, weekday over-thinker. Will trade you a great playlist for a great coffee spot.',
  'Always planning the next trip, never packing light. Ask me about the time I got lost in Lisbon.',
  'Dog person with a cat-sized ego. Fluent in sarcasm and mediocre at parallel parking.',
  'Cooking is my love language. Come hungry, leave with leftovers.',
  'Gym at 6am, movie marathons at 9pm. Balance is a myth but I\'m trying.',
  'I collect vinyl, plants and good conversations. Not necessarily in that order.',
  'Curious about everything. Currently learning pottery and how to say no to more hobbies.',
  'Sunsets, street food and spontaneous plans. Let\'s skip the small talk.',
  'Part-time dreamer, full-time snack enthusiast. Looking for a co-pilot for lazy Sundays.',
  'Big on kindness, bigger on bad puns. Friends say I\'m a great listener — I just like good stories.',
];
const ANSWERS = ['a long walk, a bad joke and a very good sandwich.', 'farmers\' market, a slow brunch and zero alarms.', 'the history of mapmaking. Seriously, ask me.', 'I once ran a half-marathon dressed as a banana.', 'cook something ambitious and order pizza anyway.', 'treats waiters well and laughs at their own jokes.'];
const GOALS = ['relationship', 'relationship', 'open', 'open', 'casual', 'friends'];
const EDU = ['Bachelor\'s', 'Master\'s', 'PhD', 'Trade school', 'High school'];

export function seedDemo() {
  if (process.env.SEED_DEMO === '0') return;
  if (q.get("SELECT COUNT(*) c FROM users WHERE role = 'user'").c > 0) return;
  const ints = q.all('SELECT id, name, category_id FROM interests');
  const byCat = new Map();
  ints.forEach((i) => { (byCat.get(i.category_id) || byCat.set(i.category_id, []).get(i.category_id)).push(i.id); });
  const cats = [...byCat.keys()];
  const pw = hashPassword(crypto.randomBytes(12).toString('hex')); // demo accounts cannot be logged into
  let s = 42;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const people = [
    ...FIRST_W.map((n) => [n, 'woman']), ...FIRST_M.map((n) => [n, 'man']), ...FIRST_N.map((n) => [n, 'nonbinary']),
  ];
  const popular = ['London', 'Paris', 'Berlin', 'New York', 'Barcelona', 'Amsterdam', 'Dubai', 'Toronto', 'Sydney', 'Tokyo', 'Cairo', 'Istanbul', 'Los Angeles', 'Lisbon'];
  const ids = [];
  tx(() => {
    people.forEach(([name, gender], idx) => {
      const cname = pick(popular);
      const city = CITIES.find((c) => c.name === cname);
      const age = 21 + Math.floor(rnd() * 19);
      const birth = `${new Date().getFullYear() - age}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`;
      const uid = q.run(
        `INSERT INTO users (email,password_hash,name,birthdate,gender,show_me,city,lat,lng,bio,job,education,height,goal,smoking,drinking,prompt_q,prompt_a,verified,is_demo,last_seen,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `${name.toLowerCase()}${idx}@demo.ember.app`, pw, name, birth, gender, 'everyone', city.label, city.lat, city.lng,
        pick(BIOS), pick(JOBS), pick(EDU), 155 + Math.floor(rnd() * 40), pick(GOALS), pick(['never', 'sometimes', 'never']), pick(['socially', 'rarely', 'never']),
        pick(PROMPTS), pick(ANSWERS), rnd() > 0.45 ? 1 : 0, 1,
        now() - Math.floor(rnd() * 1000 * 60 * 60 * 30), now() - Math.floor(rnd() * 1000 * 60 * 60 * 24 * 30)).lastInsertRowid;
      ids.push(uid);
      // photos
      for (let v = 0; v < 3; v++) {
        const file = `demo-${uid}-${v}.svg`;
        fs.writeFileSync(path.join(UPLOAD_DIR, file), portraitSvg(name, uid, v));
        q.run('INSERT INTO photos (user_id,file,pos,created_at) VALUES (?,?,?,?)', uid, file, v, now());
      }
      // interests: 2 categories, 2-3 each
      const mine = new Set();
      for (const c of [pick(cats), pick(cats)]) {
        const pool = [...byCat.get(c)];
        for (let k = 0; k < 2 + Math.floor(rnd() * 2) && pool.length; k++) mine.add(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
      }
      mine.forEach((iid) => q.run('INSERT OR IGNORE INTO user_interests VALUES (?,?)', uid, iid));
    });
    // friendships among demo users
    for (let i = 0; i < ids.length * 2; i++) {
      const a = pick(ids), b = pick(ids);
      if (a !== b) q.run("INSERT OR IGNORE INTO friendships (requester_id,addressee_id,status,created_at) VALUES (?,?, 'accepted', ?)", a, b, now());
    }
    // a few active stories
    ids.filter(() => rnd() > 0.55).forEach((uid) => {
      const file = `demo-${uid}-1.svg`;
      const age = Math.floor(rnd() * 1000 * 60 * 60 * 18);
      const caps = ['Golden hour 🌇', 'Sunday reset', 'Found the best coffee in town ☕', 'Weekend mood', '', 'New city, who dis?'];
      q.run('INSERT INTO stories (user_id,file,caption,created_at,expires_at) VALUES (?,?,?,?,?)', uid, file, pick(caps), now() - age, now() - age + 86400000);
    });
  });
  console.log(`  Seeded ${ids.length} demo profiles.`);
}
