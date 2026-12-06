import 'dotenv/config';
import { pathToFileURL } from 'url';
import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';

export const KATIHAR_SCHOOLS = [
  {
    name: "Children's Happy Home",
    code: 'CHH-KAT',
    slug: 'childrens-happy-home',
    customDomain: 'childrenshappyhome.com',
    email: 'info@childrenshappyhome.com',
    phone: '+919431200101',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Rojidpur, Katihar, Bihar 854105',
    primaryColor: '#1d4ed8',
    accentColor: '#0f172a',
    tagline: 'Nurturing Curious Minds in Rojidpur, Katihar',
    heroHeading: "Welcome to Children's Happy Home",
    heroSubheading:
      'A joyful, disciplined learning community in Rojidpur with smart classrooms, parent-teacher transparency, and safe campus transport.',
    heroImageUrl:
      'https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1200&q=80',
    promoVideoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    aboutHeading: "About Children's Happy Home",
    aboutText:
      "Founded in Katihar to deliver holistic CBSE-aligned education from Nursery to Senior Secondary, Children's Happy Home combines strong foundational academics with values, sports, and digital parent engagement.",
    principalMessage:
      'Every child learns best when parents, teachers, and the school work together with clarity and care.',
    highlights: [
      { title: 'Established Campus', value: 'Rojidpur', caption: 'Katihar, Bihar' },
      { title: 'Student-Teacher Ratio', value: '22:1', caption: 'Personal Mentorship' },
      { title: 'Digital Portal', value: '100%', caption: 'Live Attendance & Fees' },
    ],
    galleryUrls: [
      'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1577896851231-70ef18881754?auto=format&fit=crop&w=800&q=80',
    ],
  },
  {
    name: 'Delhi Public School, Katihar',
    code: 'DPS-KAT',
    slug: 'dps-katihar',
    customDomain: 'dpskatihar.com',
    email: 'admissions@dpskatihar.com',
    phone: '+919431200102',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar Bypass Road, Katihar, Bihar 854105',
    primaryColor: '#047857',
    accentColor: '#064e3b',
    tagline: 'Service Before Self • Excellence Across Eastern Bihar',
    heroHeading: 'Delhi Public School, Katihar',
    heroSubheading:
      'Empowering future leaders with modern STEM labs, Olympiad mentoring, athletics, and a unified digital campus.',
    heroImageUrl:
      'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=1200&q=80',
    promoVideoUrl: 'https://www.youtube.com/embed/aqz-KE-bpKQ',
    aboutHeading: 'Legacy of Academic Excellence',
    aboutText:
      'Delhi Public School, Katihar blends national-level CBSE rigor with robotics, performing arts, and structured sports programs.',
    principalMessage:
      'We prepare students to think critically, act ethically, and lead with confidence.',
    highlights: [
      { title: 'CBSE Affiliation', value: 'K–12', caption: 'Science, Commerce & Humanities' },
      { title: 'Smart Labs', value: '14+', caption: 'Robotics, Bio, Physics & IT' },
      { title: 'Campus Fleet', value: 'GPS Tracked', caption: 'Safe District Routes' },
    ],
    galleryUrls: [
      'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=800&q=80',
    ],
  },
  {
    name: 'Scottish Public School, Barmasia',
    code: 'SPS-KAT',
    slug: 'scottish-public-school',
    customDomain: 'scottishkatihar.com',
    email: 'office@scottishkatihar.com',
    phone: '+919431200103',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Barmasia, Katihar, Bihar 854105',
    primaryColor: '#7c3aed',
    accentColor: '#3b0764',
    tagline: 'Discipline, Character & Modern Learning in Barmasia',
    heroHeading: 'Scottish Public School, Barmasia',
    heroSubheading:
      'Building strong fundamentals in English, Mathematics, and Sciences with transparent parent communication.',
    heroImageUrl:
      'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&q=80',
    aboutHeading: 'About Scottish Public School',
    aboutText:
      'Located in Barmasia, Katihar, Scottish Public School focuses on conceptual clarity, co-curricular growth, and individualized progress tracking.',
    highlights: [
      { title: 'Location', value: 'Barmasia', caption: 'Katihar' },
      { title: 'Board', value: 'CBSE', caption: 'English Medium' },
    ],
  },
  {
    name: 'Don Bosco School, Sharifganj',
    code: 'DBS-KAT',
    slug: 'don-bosco-katihar',
    customDomain: 'donboscokatihar.com',
    email: 'info@donboscokatihar.com',
    phone: '+919431200104',
    board: 'ICSE / CBSE',
    city: 'Katihar',
    address: 'Sharifganj, Katihar, Bihar',
    primaryColor: '#b91c1c',
    accentColor: '#450a0a',
    tagline: 'Reason, Religion & Loving Kindness',
    heroHeading: 'Don Bosco School, Sharifganj',
    heroSubheading: 'Value-based education, debate, scouting, and academic distinction in Katihar.',
    heroImageUrl:
      'https://images.unsplash.com/photo-1588072432836-e10032774350?auto=format&fit=crop&w=1200&q=80',
    highlights: [{ title: 'Campus', value: 'Sharifganj', caption: 'Katihar' }],
  },
  {
    name: 'Ramakrishna Mission Vidyamandir',
    code: 'RKM-KAT',
    slug: 'ramakrishna-mission-katihar',
    customDomain: 'rkmkatihar.org',
    email: 'office@rkmkatihar.org',
    phone: '+919431200105',
    board: 'CBSE / State',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#c2410c',
    accentColor: '#431407',
    tagline: 'Man-Making & Character-Building Education',
    heroHeading: 'Ramakrishna Mission Vidyamandir, Katihar',
    heroSubheading: 'Rooted in Swami Vivekananda ideals with disciplined academics and community service.',
  },
  {
    name: 'Manipal Public School, Tiarpara',
    code: 'MPS-KAT',
    slug: 'manipal-public-school',
    customDomain: 'manipalkatihar.com',
    email: 'contact@manipalkatihar.com',
    phone: '+919431200106',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Tiarpara, Katihar, Bihar',
    primaryColor: '#0284c7',
    accentColor: '#0c4a6e',
    tagline: 'Inspiring Confident Learners in Tiarpara',
    heroHeading: 'Manipal Public School, Tiarpara',
  },
  {
    name: 'Colonels Academy, Katihar',
    code: 'COL-KAT',
    slug: 'colonels-academy-katihar',
    customDomain: 'colonelskatihar.com',
    email: 'info@colonelskatihar.com',
    phone: '+919431200107',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#15803d',
    accentColor: '#14532d',
    tagline: 'Leadership, Discipline & Academic Pride',
    heroHeading: 'Colonels Academy, Katihar',
  },
  {
    name: 'D.A.V. Public School, Katihar',
    code: 'DAV-KAT',
    slug: 'dav-katihar',
    customDomain: 'davkatihar.com',
    email: 'principal@davkatihar.com',
    phone: '+919431200108',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#d97706',
    accentColor: '#451a03',
    tagline: 'Vedic Values Meet Modern Science',
    heroHeading: 'D.A.V. Public School, Katihar',
  },
  {
    name: "St. Karen's School, Katihar",
    code: 'STK-KAT',
    slug: 'st-karens-katihar',
    customDomain: 'stkarenskatihar.com',
    email: 'info@stkarenskatihar.com',
    phone: '+919431200109',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#4f46e5',
    accentColor: '#1e1b4b',
    tagline: 'Empowering Young Minds with Care & Clarity',
    heroHeading: "St. Karen's School, Katihar",
  },
  {
    name: 'S.B.P. Vidya Vihar, Katihar',
    code: 'SBP-KAT',
    slug: 'sbp-vidya-vihar',
    customDomain: 'sbpvidyavihar.com',
    email: 'office@sbpvidyavihar.com',
    phone: '+919431200110',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#be123c',
    accentColor: '#4c0519',
    tagline: 'Knowledge, Ethics & Holistic Growth',
    heroHeading: 'S.B.P. Vidya Vihar, Katihar',
  },
  {
    name: 'Bijendra Public School, Katihar',
    code: 'BPS-KAT',
    slug: 'bijendra-public-school',
    customDomain: 'bijendrakatihar.com',
    email: 'info@bijendrakatihar.com',
    phone: '+919431200111',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#0f766e',
    accentColor: '#134e4a',
    tagline: 'Shaping Tomorrow’s Achievers',
    heroHeading: 'Bijendra Public School, Katihar',
  },
  {
    name: 'Glenhill Public School, Katihar',
    code: 'GPS-KAT',
    slug: 'glenhill-public-school',
    customDomain: 'glenhillkatihar.com',
    email: 'hello@glenhillkatihar.com',
    phone: '+919431200112',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#4338ca',
    accentColor: '#1e1b4b',
    tagline: 'Creative Classrooms & Strong Foundations',
    heroHeading: 'Glenhill Public School, Katihar',
  },
  {
    name: 'Teomal World School, Katihar',
    code: 'TWS-KAT',
    slug: 'teomal-world-school',
    customDomain: 'teomalworld.com',
    email: 'admissions@teomalworld.com',
    phone: '+919431200113',
    board: 'CBSE',
    city: 'Katihar',
    address: 'Katihar, Bihar',
    primaryColor: '#0369a1',
    accentColor: '#082f49',
    tagline: 'Global Outlook, Local Roots in Katihar',
    heroHeading: 'Teomal World School, Katihar',
  },
];

const upsertScopedUser = async (client, { name, email, phone, passwordHash }) => {
  const existing = await client.query(
    'SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1',
    [email.toLowerCase()]
  );
  if (existing.rows[0]) {
    await client.query(
      `UPDATE users SET name = $2, phone = $3, password_hash = $4, is_active = TRUE WHERE id = $1`,
      [existing.rows[0].id, name, phone, passwordHash]
    );
    return existing.rows[0].id;
  }
  const inserted = await client.query(
    `INSERT INTO users (name, email, phone, password_hash, is_active)
     VALUES ($1, $2, $3, $4, TRUE) RETURNING id`,
    [name, email.toLowerCase(), phone, passwordHash]
  );
  return inserted.rows[0].id;
};

export const seedKatiharSchools = async ({ env = process.env, db = pool } = {}) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run Katihar demo seed script in production');
  }

  const demoPassword = env.DEMO_SEED_PASSWORD || 'DemoPass@123';
  const passwordHash = await bcrypt.hash(demoPassword, 10);
  const client = await db.connect();

  try {
    await client.query('BEGIN');
    const results = [];

    for (let idx = 0; idx < KATIHAR_SCHOOLS.length; idx += 1) {
      const s = KATIHAR_SCHOOLS[idx];
      const schoolRes = await client.query(
        `INSERT INTO schools (name, code, email, phone)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE
           SET name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone
         RETURNING id`,
        [s.name, s.code, s.email, s.phone]
      );
      const schoolId = schoolRes.rows[0].id;

      await client.query(
        `INSERT INTO school_sites (
           school_id, slug, custom_domain, tagline, board, city, address,
           primary_color, accent_color, hero_heading, hero_subheading,
           hero_image_url, promo_video_url, about_heading, about_text,
           principal_message, highlights, gallery_urls
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11,
           $12, $13, $14, $15,
           $16, $17::jsonb, $18::jsonb
         )
         ON CONFLICT (school_id) DO UPDATE SET
           slug = EXCLUDED.slug,
           custom_domain = EXCLUDED.custom_domain,
           tagline = EXCLUDED.tagline,
           board = EXCLUDED.board,
           city = EXCLUDED.city,
           address = EXCLUDED.address,
           primary_color = EXCLUDED.primary_color,
           accent_color = EXCLUDED.accent_color,
           hero_heading = EXCLUDED.hero_heading,
           hero_subheading = COALESCE(EXCLUDED.hero_subheading, school_sites.hero_subheading),
           hero_image_url = COALESCE(EXCLUDED.hero_image_url, school_sites.hero_image_url),
           promo_video_url = COALESCE(EXCLUDED.promo_video_url, school_sites.promo_video_url),
           about_heading = COALESCE(EXCLUDED.about_heading, school_sites.about_heading),
           about_text = COALESCE(EXCLUDED.about_text, school_sites.about_text),
           principal_message = COALESCE(EXCLUDED.principal_message, school_sites.principal_message),
           highlights = EXCLUDED.highlights,
           gallery_urls = EXCLUDED.gallery_urls`,
        [
          schoolId,
          s.slug,
          s.customDomain,
          s.tagline || `${s.name} • ${s.city}`,
          s.board || 'CBSE',
          s.city || 'Katihar',
          s.address || 'Katihar, Bihar',
          s.primaryColor,
          s.accentColor,
          s.heroHeading || s.name,
          s.heroSubheading ||
            `Welcome to ${s.name}'s independent digital campus and management portal.`,
          s.heroImageUrl || null,
          s.promoVideoUrl || null,
          s.aboutHeading || `About ${s.name}`,
          s.aboutText ||
            `${s.name} maintains an isolated academic, fee, and student portal powered by a unified multi-tenant architecture.`,
          s.principalMessage || null,
          JSON.stringify(s.highlights || [{ title: 'Campus', value: s.city, caption: s.board }]),
          JSON.stringify(s.galleryUrls || []),
        ]
      );

      // Isolated academic year, classes, sections, subjects, and sample admin/teacher/student per school
      await client.query(
        `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
         VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
         ON CONFLICT (school_id, name) DO NOTHING`,
        [schoolId]
      );
      const ayRes = await client.query(
        `SELECT id FROM academic_years WHERE school_id = $1 AND name = '2026-27'`,
        [schoolId]
      );
      const ayId = ayRes.rows[0].id;

      const cRes = await client.query(
        `INSERT INTO classes (school_id, name, display_order, allow_student_login)
         VALUES ($1, 'Class 8', 8, TRUE)
         ON CONFLICT (school_id, name) DO UPDATE SET allow_student_login = TRUE
         RETURNING id`,
        [schoolId]
      );
      const secRes = await client.query(
        `INSERT INTO sections (school_id, class_id, name, capacity)
         VALUES ($1, $2, 'A', 40)
         ON CONFLICT (class_id, name) DO UPDATE SET capacity = 40
         RETURNING id`,
        [schoolId, cRes.rows[0].id]
      );
      await client.query(
        `INSERT INTO subjects (school_id, name, code)
         VALUES ($1, 'Mathematics', 'MATH'), ($1, 'Science', 'SCI')
         ON CONFLICT (school_id, name) DO NOTHING`,
        [schoolId]
      );

      const numSuffix = String(idx + 1).padStart(2, '0');
      const adminId = await upsertScopedUser(client, {
        name: `Principal (${s.name})`,
        email: `admin@${s.slug}.edu.in`,
        phone: `+91943130${numSuffix}1`,
        passwordHash,
      });
      const teacherId = await upsertScopedUser(client, {
        name: `Faculty (${s.name})`,
        email: `teacher@${s.slug}.edu.in`,
        phone: `+91943130${numSuffix}2`,
        passwordHash,
      });
      const studentUserId = await upsertScopedUser(client, {
        name: `Student (${s.code})`,
        email: `student@${s.slug}.edu.in`,
        phone: `+91943130${numSuffix}3`,
        passwordHash,
      });

      for (const [uid, role] of [
        [adminId, 'admin'],
        [teacherId, 'teacher'],
        [studentUserId, 'student'],
      ]) {
        await client.query(
          `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
           VALUES ($1, $2, $3, TRUE)
           ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
          [uid, schoolId, role]
        );
      }

      await client.query(
        `INSERT INTO teachers (school_id, user_id, employee_code, qualification, specialization, status)
         VALUES ($1, $2, $3, 'M.Sc', 'Mathematics', 'active')
         ON CONFLICT (school_id, user_id) DO NOTHING`,
        [schoolId, teacherId, `TCH-${s.code}-01`]
      );

      const stRes = await client.query(
        `INSERT INTO students (school_id, user_id, scholar_number, full_name, dob, gender, status)
         VALUES ($1, $2, $3, $4, '2012-08-15', 'male', 'active')
         ON CONFLICT (school_id, scholar_number) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING id`,
        [schoolId, studentUserId, `SCH-${s.code}-01`, `Rohan Kumar (${s.code})`]
      );

      await client.query(
        `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, roll_number, status)
         VALUES ($1, $2, $3, $4, $5, 1, 'active')
         ON CONFLICT (student_id, academic_year_id) DO NOTHING`,
        [schoolId, stRes.rows[0].id, ayId, cRes.rows[0].id, secRes.rows[0].id]
      );

      results.push({ id: schoolId, code: s.code, slug: s.slug });
    }

    await client.query('COMMIT');
    console.log(`Seeded ${results.length} independent Katihar schools with white-label sites & isolated accounts.`);
    return results;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  seedKatiharSchools()
    .then(async () => {
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Katihar seed failed:', err.message);
      await pool.end();
      process.exit(1);
    });
}
