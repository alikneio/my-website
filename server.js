console.log("🟢 Server starting...");

 // دايمًا بالبداية
if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}
const express = require('express');
const axios = require('axios');
const path = require('path');
const cookieParser = require('cookie-parser');
const multer = require('multer');






// ثالثاً: تحديد PORT بعد تحميل dotenv
const PORT = process.env.PORT || 3000;

// بعدها استورد أي شيء بيحتاج PORT أو ENV
const { dailycardAPI, verifyPlayerId } = require('./services/dailycard');
const { v4: uuidv4 } = require('uuid');
// 🔽 عدّل هول:
const { getSmmServices, createSmmOrder, getSmmOrderStatus } = require('./services/smmgen');

// (رح نرجع لـ syncSMM بعد شوي)
const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');
const sendOrderStatusTelegram = require('./utils/sendOrderStatusTelegram');
const sendTelegramMessage = require('./utils/sendTelegramNotification');
const uploadNone = multer();
const crypto = require('crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");





const fs = require('fs');
const whishUploadDir = path.join(__dirname, 'public', 'uploads', 'whish');

fs.mkdirSync(whishUploadDir, { recursive: true });

const allowedWhishTypes = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, whishUploadDir);
  },

  filename: (req, file, cb) => {
    const extension = allowedWhishTypes[file.mimetype];

    cb(
      null,
      `whish_${crypto.randomBytes(16).toString('hex')}${extension}`
    );
  }
});

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 3,
    fieldSize: 2048
  },

  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    const expectedExtension = allowedWhishTypes[file.mimetype];

    const validExtension =
      file.mimetype === 'image/jpeg'
        ? ['.jpg', '.jpeg'].includes(extension)
        : extension === expectedExtension;

    if (!expectedExtension || !validExtension) {
      return cb(new Error('INVALID_WHISH_IMAGE'));
    }

    cb(null, true);
  }
});


// Secure Whish upload middleware
const secureWhishUpload = (req, res, next) => {
  upload.single('proofImage')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).send(
            'Image is too large. Maximum allowed size is 5MB.'
          );
        }

        return res.status(400).send(
          'Invalid upload request.'
        );
      }

      if (err.message === 'INVALID_WHISH_IMAGE') {
        return res.status(400).send(
          'Only JPG, PNG and WebP images are allowed.'
        );
      }

      console.error('Whish upload error:', err);
      return res.status(500).send('Upload failed.');
    }

    next();
  });
};


// Verify actual image file signature
const verifyWhishImage = async (req, res, next) => {
  if (!req.file) {
    return res.status(400).send(
      'Payment proof image is required.'
    );
  }

  const filePath = req.file.path;

  const deleteUploadedFile = async () => {
    try {
      await fs.promises.unlink(filePath);
    } catch (err) {
      console.error('Whish cleanup error:', err);
    }
  };

  try {
    const handle = await fs.promises.open(filePath, 'r');

    let buffer;

    try {
      buffer = Buffer.alloc(12);
      const { bytesRead } = await handle.read(
        buffer,
        0,
        12,
        0
      );

      buffer = buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }

    const isJPEG =
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;

    const isPNG =
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(
        Buffer.from([
          0x89, 0x50, 0x4e, 0x47,
          0x0d, 0x0a, 0x1a, 0x0a
        ])
      );

    const isWEBP =
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';

    const expectedMime = req.file.mimetype;

    const valid =
      (isJPEG && expectedMime === 'image/jpeg') ||
      (isPNG && expectedMime === 'image/png') ||
      (isWEBP && expectedMime === 'image/webp');

    if (!valid) {
      await deleteUploadedFile();

      return res.status(400).send(
        'Invalid image content. Please upload a real JPG, PNG or WebP image.'
      );
    }

    next();

  } catch (err) {
    console.error('Whish image verification error:', err);

    await deleteUploadedFile();

    return res.status(500).send(
      'Unable to verify uploaded image.'
    );
  }
};





 // تمت إضافته لأنه ضروري

// 1. تعريف التطبيق والبورت أولاً
const app = express();



// 2. إعداد محرك القوالب
app.set('view engine', 'ejs');

const { pool: db, promisePool, query } = require('./database');
const makeSyncSMMJob = require('./jobs/syncSMM');
const syncSMM = makeSyncSMMJob(db, promisePool);
const makeSyncJob = require('./jobs/syncProviderOrders');
const syncJob = makeSyncJob(db, promisePool);
const makeSyncFiveSimCatalogJob =
  require('./jobs/syncFiveSimCatalog');

const syncFiveSimCatalog =
  makeSyncFiveSimCatalogJob(promisePool);
  const {
  startFiveSimOrderJob
} = require('./jobs/fivesim-order-job');


// ===============================
//  User Levels & Discounts System
// ===============================

// حساب مستوى المستخدم والخصم بناءً على total_spent
async function recalcUserLevel(userId) {
  try {
    const [rows] = await promisePool.query(
      `SELECT total_spent, level, level_mode
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    );

    if (!rows.length) return;

    const user = rows[0];

    
    if (user.level_mode === 'manual') {
      return;
    }

    const totalSpent = Number(user.total_spent || 0);

    let newLevel = 1;

    if (totalSpent >= 10000) {
      newLevel = 5;
    } else if (totalSpent >= 5000) {
      newLevel = 4;
    } else if (totalSpent >= 1500) {
      newLevel = 3;
    } else if (totalSpent >= 500) {
      newLevel = 2;
    }

    await promisePool.query(
      `UPDATE users
       SET level = ?
       WHERE id = ?
         AND level_mode = 'auto'`,
      [newLevel, userId]
    );

  } catch (err) {
    console.error('❌ Error recalculating user level:', err);
  }
}

async function chooseBestFiveSimOffer({
  countryId,
  serviceId,
  selectionMode = 'balanced',
  minimumRate = 0,
  maximumProviderPrice = null
}) {
  const params = [
    countryId,
    serviceId,
    Number(minimumRate || 0)
  ];

  let maxPriceSql = '';

  if (
    maximumProviderPrice !== null &&
    Number.isFinite(Number(maximumProviderPrice))
  ) {
    maxPriceSql = 'AND fp.provider_price <= ?';
    params.push(Number(maximumProviderPrice));
  }

  let orderSql;

  if (selectionMode === 'cheapest') {
    orderSql = `
      fp.provider_price ASC,
      fp.delivery_rate DESC,
      fp.available_count DESC
    `;
  } else if (selectionMode === 'quality') {
    orderSql = `
      fp.delivery_rate DESC,
      fp.provider_price ASC,
      fp.available_count DESC
    `;
  } else {
    // Balanced:
    // نفضّل عرض بجودة منيحة، وبعدها الأرخص
    orderSql = `
      CASE
        WHEN fp.delivery_rate >= 80 THEN 0
        WHEN fp.delivery_rate >= 60 THEN 1
        WHEN fp.delivery_rate >= 40 THEN 2
        ELSE 3
      END ASC,
      fp.provider_price ASC,
      fp.delivery_rate DESC,
      fp.available_count DESC
    `;
  }

  const [rows] = await promisePool.query(
    `
    SELECT
      fp.id AS price_id,
      fp.provider_price,
      fp.available_count,
      fp.delivery_rate,

      fc.code AS country_code,
      fs.product_code AS service_code,
      fo.operator_code

    FROM fivesim_prices fp

    JOIN fivesim_countries fc
      ON fc.id = fp.country_id

    JOIN fivesim_services fs
      ON fs.id = fp.service_id

    JOIN fivesim_operators fo
      ON fo.id = fp.operator_id

    WHERE fp.country_id = ?
      AND fp.service_id = ?
      AND fp.available_count > 0
      AND fp.is_out_of_stock = 0
      AND fp.provider_price > 0
      AND COALESCE(fp.delivery_rate, 0) >= ?
      ${maxPriceSql}

    ORDER BY ${orderSql}

    LIMIT 10
    `,
    params
  );

  return rows || [];
}

function parseFiveSimDate(value) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  // database.js يستخدم UTC
  return date
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}

function extractFiveSimProviderPrice(data, fallback = 0) {
  const possibleValues = [
    data?.price,
    data?.cost,
    data?.product?.price,
    fallback,
  ];

  for (const value of possibleValues) {
    const number = Number(value);

    if (Number.isFinite(number) && number >= 0) {
      return number;
    }
  }

  return 0;
}

function isRetryableFiveSimPurchaseError(error) {
  const message = String(
    error?.providerPayload?.message ||
    error?.providerPayload?.error ||
    error?.message ||
    ''
  ).toLowerCase();

  const status = Number(error?.httpStatus || 0);

  return (
    status === 400 ||
    status === 404 ||
    status === 409 ||
    status === 429 ||
    message.includes('no free phones') ||
    message.includes('no phones') ||
    message.includes('not available') ||
    message.includes('operator') ||
    message.includes('limit') ||
    message.includes('rate')
  );
}

// =============================================
// 5SIM — Buy Virtual Number
// =============================================

// ❷ احسب الخصم الفعلي للمستخدم (VIP + Level بنفس الوقت)
function getUserEffectiveDiscount(user) {
  if (!user) return 0;

  // (A) أولوية 1: خصم يدوي VIP محفوظ في users.discount_percent
  const manual = Number(user.discount_percent || 0);
  if (Number.isFinite(manual) && manual > 0) {
    return manual;
  }

  // (B) أولوية 2: خصم حسب LEVEL
  const level = Number(user.level || 1);
  let levelDiscount = 0;

  // عدّل الأرقام حسب النظام اللي بدك ياه
  if (level === 2) levelDiscount = 2;
  else if (level === 3) levelDiscount = 4;
  else if (level === 4) levelDiscount = 6;
  else if (level >= 5) levelDiscount = 10; // مثال: لفل 5 وما فوق 8%

  return levelDiscount;
}

// ❸ دالة مساعدة لتطبيق خصم المستخدم على سعر واحد (تستعمل في /buy و غيره)
function applyUserDiscount(rawPrice, user) {
  const price = Number(rawPrice || 0);
  if (!Number.isFinite(price) || price <= 0) return 0;

  const discount = getUserEffectiveDiscount(user);
  if (!discount || discount <= 0) {
    return Number(price.toFixed(2));
  }

  const discounted = price - (price * (discount / 100));
  return Number(discounted.toFixed(2));
}

// ❹ تطبيق الخصم على List من الـ products (تُستخدم في صفحات المنتجات)
function applyUserDiscountToProducts(products, user) {
  const discRaw = getUserEffectiveDiscount(user);
  const disc = Number(discRaw);

  // دايمًا رجّع Array جديدة (ما ترجع نفس المرجع)
  if (!Array.isArray(products)) return [];

  // خصم غير صالح أو 0 → رجّع نسخة بدون تعديل
  if (!Number.isFinite(disc) || disc <= 0) {
    return products.map(p => ({ ...p }));
  }

  // clamp: ما نخلي الخصم أكتر من 100
  const safeDisc = Math.min(Math.max(disc, 0), 100);

  return products.map(p => {
    // تأكد p object
    if (!p || typeof p !== 'object') return p;

    const base = Number(
      p.price ??
      p.unit_price ??
      p.custom_price ??
      0
    );

    // إذا السعر مش صالح أو <=0 رجّع المنتج بدون ما تغيّر عليه
    if (!Number.isFinite(base) || base <= 0) {
      return { ...p };
    }

    const final = Number(((base * (100 - safeDisc)) / 100).toFixed(2));

    // رجّع object جديد مع الحفاظ على باقي الحقول مثل is_out_of_stock
    return {
      ...p,
      original_price: base,
      effective_discount: safeDisc,
      price: final
    };
  });
}



function normalizeUserLevel(user) {
  const level = parseInt(user?.level || 1, 10);

  if (!Number.isFinite(level)) return 1;

  return Math.min(Math.max(level, 1), 5);
}

function getLocalProductPriceForUser(product, user) {
  const retailPrice = Number(product?.price || 0);

  // Dealer pricing disabled => everyone pays retail price
  if (Number(product?.dealer_pricing_enabled) !== 1) {
    return retailPrice;
  }

  const level = normalizeUserLevel(user);

  // Level 1 is always retail
  if (level <= 1) {
    return retailPrice;
  }

  const levelPrice = product?.[`level_${level}_price`];

  // Missing/invalid dealer price => safely fall back to retail
  if (
    levelPrice === null ||
    levelPrice === undefined ||
    levelPrice === ''
  ) {
    return retailPrice;
  }

  const parsedPrice = Number(levelPrice);

  if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
    return retailPrice;
  }

  return parsedPrice;
}

function getLocalOptionPriceForUser(option, product, user) {
  const retailPrice = Number(option?.price || 0);

  // Dealer pricing is controlled by the parent product
  if (Number(product?.dealer_pricing_enabled) !== 1) {
    return retailPrice;
  }

  const level = normalizeUserLevel(user);

  if (level <= 1) {
    return retailPrice;
  }

  const levelPrice = option?.[`level_${level}_price`];

  if (
    levelPrice === null ||
    levelPrice === undefined ||
    levelPrice === ''
  ) {
    return retailPrice;
  }

  const parsedPrice = Number(levelPrice);

  if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
    return retailPrice;
  }

  return parsedPrice;
}

function applyDealerPricingToProducts(products, user) {
  if (!Array.isArray(products)) return [];

  let manualDiscountPercent =
    Number(user?.discount_percent || 0);

  if (!Number.isFinite(manualDiscountPercent)) {
    manualDiscountPercent = 0;
  }

  manualDiscountPercent = Math.min(
    Math.max(manualDiscountPercent, 0),
    100
  );

  return products.map(product => {
    const retailPrice = Number(product.price || 0);

    // First: calculate price according to L1-L5
    const dealerPrice = getLocalProductPriceForUser(
      product,
      user
    );

    // Second: apply manual discount_percent if present
    const finalPriceRaw =
      Number(dealerPrice || 0) *
      (1 - manualDiscountPercent / 100);

    const finalPrice = Number(
      finalPriceRaw.toFixed(2)
    );

    return {
      ...product,

      // Final price shown to customer
      price: finalPrice,

      // Original retail price
      original_price: retailPrice,

      // Price after dealer level, before manual discount
      dealer_price: Number(dealerPrice || 0),

      // Useful later for UI
      manual_discount_percent: manualDiscountPercent,

      user_level: normalizeUserLevel(user),

      dealer_pricing_applied:
        Number(product.dealer_pricing_enabled) === 1 &&
        normalizeUserLevel(user) >= 2 &&
        Number(dealerPrice) !== retailPrice
    };
  });
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(cookieParser());

const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);

// ✅ جيب نفس pool تبع مشروعك
const { pool } = require('./database');

// خلف Proxy (Railway/NGINX) لازم نثق بالـ proxy للـ secure cookies
app.set('trust proxy', 1);

const isProd = process.env.NODE_ENV === 'production';

// ✅ خلي MySQLStore يستخدم الـ pool بدل ما يعمل اتصالات لحالو
const sessionStore = new MySQLStore(
  {
    clearExpired: true,
    checkExpirationInterval: 15 * 60 * 1000, // كل 15 دقيقة
    expiration: 24 * 60 * 60 * 1000,         // يوم

    // إذا جدول sessions موجود وما بدك ينشئه، خليه false (default)
    // createDatabaseTable: false,
    // schema: { tableName: 'sessions' },
  },
  pool
);

// تفعيل الجلسات باستخدام MySQLStore
app.use(
  session({
    name: process.env.SESSION_NAME || 'akcell_sid',
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,

    // (اختياري لكنه مفيد لتخفيف writes على DB)
    // rolling: true,

    cookie: {
      maxAge: 1000 * 60 * 60 * 24, // يوم
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
    },
  })
);





const setTelegramChatId = require('./telegram/setTelegramChatId');
app.use('/', setTelegramChatId);



app.use((req, res, next) => {
  res.locals.user = req.session.user || null;

  // ✅ عداد الإشعارات
  if (req.session.user) {
    const userId = req.session.user.id;
    const sql = "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = FALSE";

    db.query(sql, [userId], (err, result) => {
      if (!err) {
        res.locals.unreadCount = result[0].unreadCount;
      } else {
        res.locals.unreadCount = 0;
      }
      next();
    });
  } else {
    res.locals.unreadCount = 0;
    next();
  }
});
function checkUser(req, res, next) {
  if (req.session && req.session.user) {
    next();
  } else {
    res.redirect('/login'); // أو أي صفحة تسجيل الدخول عندك
  }
}

function withTimeout(promise, ms = 4000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Telegram timeout')), ms))
  ]);
}






// Middlewares
const checkAuth = (req, res, next) => {
    if (req.session.user) next();
    else res.redirect('/login');
};

const checkWhishUploadAuth = (req, res, next) => {
  if (!req.session?.user?.id) {
    return res.redirect(303, '/login');
  }

  next();
};

const checkAuthJson = (req, res, next) => {
  if (req.session?.user) return next();
  return res.status(401).json({ success: false, message: "Session expired. Please log in.", data: null });
};


const checkAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') next();
    else res.status(403).send('Access Denied');
};



const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,

  standardHeaders: 'draft-8',
  legacyHeaders: false,

  // Successful logins do not count toward the limit.
  skipSuccessfulRequests: true,

  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
    showCaptcha: true
  }
});



const adminBalanceCsrfToken = (req, res, next) => {
  if (!req.session.adminBalanceCsrfToken) {
    req.session.adminBalanceCsrfToken =
      crypto.randomBytes(32).toString('hex');
  }

  res.locals.adminBalanceCsrfToken =
    req.session.adminBalanceCsrfToken;

  res.set('Cache-Control', 'no-store');
  next();
};

const verifyAdminBalanceCsrf = (req, res, next) => {
  const expected = req.session?.adminBalanceCsrfToken;
  const provided = req.body?._csrf;

  if (
    typeof expected !== 'string' ||
    typeof provided !== 'string' ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    !/^[a-f0-9]{64}$/.test(provided)
  ) {
    return res.status(403).send(
      'Invalid security token. Refresh the page and try again.'
    );
  }

  const valid = crypto.timingSafeEqual(
    Buffer.from(expected, 'hex'),
    Buffer.from(provided, 'hex')
  );

  if (!valid) {
    return res.status(403).send(
      'Invalid security token. Refresh the page and try again.'
    );
  }

  next();
};


// ==========================================
// AK CELL RESELLER API - DEVELOPER ACCESS
// ==========================================
const checkDeveloperAccess = async (req, res, next) => {
  const userId = Number(req.session?.user?.id);

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.redirect('/login');
  }

  try {
    const [rows] = await promisePool.query(
      `
        SELECT id, api_enabled
        FROM users
        WHERE id = ?
        LIMIT 1
      `,
      [userId]
    );

    if (!rows.length || Number(rows[0].api_enabled) !== 1) {
      return res.status(403).send(
        'Access Denied - Developer API access is not enabled.'
      );
    }

    return next();

  } catch (error) {
    console.error(
      '❌ Developer access verification error:',
      error
    );

    return res.status(503).send(
      'Developer Center is temporarily unavailable.'
    );
  }
};



/**
 * AK CELL RESELLER API
 * Rate limiting for API v1
 *
 * 60 requests per minute per client IP.
 */
const resellerApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,

  standardHeaders: 'draft-8',
  legacyHeaders: false,

  // Keep failed authentication attempts counted.
  skipSuccessfulRequests: false,
  skipFailedRequests: false,

  keyGenerator: (req) => {
    const ip = req.ip || req.socket.remoteAddress;

    return ipKeyGenerator(ip, 56);
  },

  handler: (req, res) => {
    return res.status(429).json({
      success: false,
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many API requests. Please try again later.'
    });
  }
});

// Apply only to the reseller API namespace.
app.use('/api/v1', resellerApiLimiter);



const authenticateResellerApi = async (req, res, next) => {
  res.set('Cache-Control', 'no-store');

  try {
    const authorization = req.get('Authorization') || '';

    const match = /^Bearer (akc_live_[a-f0-9]{64})$/i.exec(
      authorization
    );

    if (!match) {
      return res.status(401).json({
        success: false,
        error: 'INVALID_API_KEY',
        message: 'A valid API key is required.'
      });
    }

    const rawKey = match[1];

    const keyHash = crypto
      .createHash('sha256')
      .update(rawKey)
      .digest('hex');

    const [rows] = await promisePool.query(
      `
        SELECT
          k.id AS api_key_id,
          k.user_id,
          k.key_name,
          u.username,
          u.level,
          u.balance
        FROM reseller_api_keys k
        INNER JOIN users u ON u.id = k.user_id
        WHERE k.key_hash = ?
          AND k.is_active = 1
          AND u.api_enabled = 1
        LIMIT 1
      `,
      [keyHash]
    );

    if (!rows.length) {
      return res.status(401).json({
        success: false,
        error: 'INVALID_API_KEY',
        message: 'API key is invalid, revoked, or disabled.'
      });
    }

    const account = rows[0];

    req.resellerApi = {
      keyId: Number(account.api_key_id),
      userId: Number(account.user_id),
      username: account.username,
      level: Number(account.level),
      balance: Number(account.balance)
    };

    return next();

  } catch (error) {
    console.error(
      'Reseller API authentication error:',
      error
    );

    return res.status(503).json({
      success: false,
      error: 'SERVICE_UNAVAILABLE',
      message: 'API authentication is temporarily unavailable.'
    });
  }
};


// ==========================================
// AK CELL API V1 - ACCOUNT
// ==========================================

app.get(
  '/api/v1/account',
  authenticateResellerApi,
  async (req, res) => {

    const account = req.resellerApi;

    return res.status(200).json({
      success: true,
      data: {
        id: account.userId,
        username: account.username,
        dealer_level: account.level,
        balance: account.balance,
        currency: 'USD',
        api_access: true
      }
    });
  }
);



/**
 * AK CELL RESELLER API V1
 * GET /api/v1/products
 *
 * Read-only local SQL product catalog.
 * Only explicitly API-enabled, active products.
 */
app.get('/api/v1/products', authenticateResellerApi, async (req, res) => {
  res.set('Cache-Control', 'no-store');

  try {
    const userId = req.resellerApi.userId;

    // Read the latest pricing settings from the shared user account.
    const [[user]] = await promisePool.query(
      `SELECT id, level, discount_percent
       FROM users
       WHERE id = ?
         AND api_enabled = 1
       LIMIT 1`,
      [userId]
    );

    if (!user) {
      return res.status(403).json({
        success: false,
        error: 'API_ACCESS_DISABLED'
      });
    }

    // Local SQL products only.
    const [products] = await promisePool.query(
      `SELECT *
       FROM products
       WHERE api_enabled = 1
         AND active = 1
       ORDER BY main_category ASC,
                sub_category ASC,
                sort_order ASC,
                id ASC
       LIMIT 500`
    );

    console.log('[API PRODUCTS DEBUG]', {
  databaseProductsCount: products.length,
  firstIds: products.slice(0, 10).map(p => p.id)
});

    if (!products.length) {
      return res.json({
        success: true,
        data: [],
        count: 0,
        currency: 'USD'
      });
    }

    const productIds = products.map(p => p.id);

    // Read active checkout options in one query.
    const [options] = await promisePool.query(
      `SELECT
         id, product_id, option_label, option_value,
         price,
         level_2_price, level_3_price,
         level_4_price, level_5_price,
         sort_order
       FROM product_checkout_options
       WHERE product_id IN (?)
         AND is_active = 1
       ORDER BY sort_order ASC, id ASC`,
      [productIds]
    );

    // Count available local stock without exposing codes.
    const [stockRows] = await promisePool.query(
      `SELECT product_id, COUNT(*) AS available
       FROM product_stock_items
       WHERE product_id IN (?)
         AND status = 'available'
       GROUP BY product_id`,
      [productIds]
    );

    const stockMap = new Map(
      stockRows.map(row => [
        Number(row.product_id),
        Number(row.available)
      ])
    );

    const optionsMap = new Map();

    for (const option of options) {
      const productId = Number(option.product_id);

      if (!optionsMap.has(productId)) {
        optionsMap.set(productId, []);
      }

      optionsMap.get(productId).push(option);
    }

    const manualDiscount = Math.min(
      Math.max(Number(user.discount_percent || 0), 0),
      100
    );

    const applyManualDiscount = (price) =>
      Number((price * (1 - manualDiscount / 100)).toFixed(2));

    const data = products.map(product => {
      const id = Number(product.id);

      // Reuse the website's existing dealer pricing logic.
      const dealerPrice = getLocalProductPriceForUser(
        product,
        user
      );

      const finalPrice = applyManualDiscount(dealerPrice);

      const productOptions = (optionsMap.get(id) || []).map(option => {
        const optionDealerPrice = getLocalOptionPriceForUser(
          option,
          product,
          user
        );

        return {
          id: Number(option.id),
          label: option.option_label,
          value: option.option_value,
          price: applyManualDiscount(optionDealerPrice)
        };
      });

      const deliveryMode = String(
        product.delivery_mode || 'manual'
      ).toLowerCase();

      const availableStock = stockMap.get(id) || 0;

      const isOutOfStock =
  Number(product.is_out_of_stock) === 1 ||
  (deliveryMode === 'stock' && availableStock === 0);

      return {
        id,
        name: product.name,
        category: product.main_category,
        subcategory: product.sub_category,
        image: product.image || null,

        price: finalPrice,
        currency: 'USD',

        options: productOptions,

        availability: isOutOfStock
          ? 'out_of_stock'
          : 'available'
      };
    });

    return res.status(200).json({
      success: true,
      data,
      count: data.length,
      currency: 'USD'
    });

  } catch (error) {
    console.error('Reseller products API error:', error);

    return res.status(503).json({
      success: false,
      error: 'PRODUCTS_UNAVAILABLE',
      message: 'Product catalog is temporarily unavailable.'
    });
  }
});



/**
 * AK CELL RESELLER API V1
 * GET /api/v1/products/:id
 *
 * Read-only product details.
 */
app.get('/api/v1/products/:id', authenticateResellerApi, async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const productId = Number(req.params.id);

  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_PRODUCT_ID',
      message: 'Invalid product ID.'
    });
  }

  try {
    const [[user]] = await promisePool.query(
      `SELECT id, level, discount_percent
       FROM users
       WHERE id = ?
         AND api_enabled = 1
       LIMIT 1`,
      [req.resellerApi.userId]
    );

    if (!user) {
      return res.status(403).json({
        success: false,
        error: 'API_ACCESS_DISABLED'
      });
    }

    const [[product]] = await promisePool.query(
      `SELECT *
       FROM products
       WHERE id = ?
         AND api_enabled = 1
         AND active = 1
       LIMIT 1`,
      [productId]
    );

    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'PRODUCT_NOT_FOUND',
        message: 'Product not found or unavailable through API.'
      });
    }

    const [options] = await promisePool.query(
      `SELECT
         id, option_label, option_value, price,
         level_2_price, level_3_price,
         level_4_price, level_5_price
       FROM product_checkout_options
       WHERE product_id = ?
         AND is_active = 1
       ORDER BY sort_order ASC, id ASC`,
      [productId]
    );

    const [[stock]] = await promisePool.query(
      `SELECT COUNT(*) AS available
       FROM product_stock_items
       WHERE product_id = ?
         AND status = 'available'`,
      [productId]
    );

    const discount = Math.min(
      Math.max(Number(user.discount_percent || 0), 0),
      100
    );

    const finalPrice = price =>
      Number((Number(price) * (1 - discount / 100)).toFixed(2));

    const dealerPrice = getLocalProductPriceForUser(
      product,
      user
    );

    const deliveryMode = String(
      product.delivery_mode || 'manual'
    ).toLowerCase().trim();

    const availableStock = Number(stock.available || 0);

    const outOfStock =
      Number(product.is_out_of_stock) === 1 ||
      (deliveryMode === 'stock' && availableStock === 0);

    const formattedOptions = options.map(option => ({
      id: Number(option.id),
      label: option.option_label,
      value: option.option_value,
      price: finalPrice(
        getLocalOptionPriceForUser(option, product, user)
      )
    }));




    // ==========================================
    // RESELLER API - CHECKOUT REQUIREMENTS
    // ==========================================

    const rawCheckoutFlow = String(
      product.checkout_flow || 'player_id'
    ).trim().toLowerCase();

    const checkoutFlow = [
      'player_id',
      'account_choice',
      'no_details'
    ].includes(rawCheckoutFlow)
      ? rawCheckoutFlow
      : 'player_id';

    const checkoutFields = [];

    if (checkoutFlow === 'player_id') {
      checkoutFields.push({
        name: 'player_id',
        label: String(
          product.player_id_label || 'Player ID'
        ),
        type: 'text',
        required: Number(product.requires_player_id) === 1
      });
    }

    if (checkoutFlow === 'account_choice') {
      checkoutFields.push({
        name: 'checkout_choice',
        label: 'Account Type',
        type: 'select',
        required: true,
        default: 'own_account',
        options: [
          {
            value: 'own_account',
            label: 'Use My Own Account'
          },
          {
            value: 'account_from_us',
            label: 'Account From Us'
          }
        ]
      });

      checkoutFields.push({
        name: 'account_email',
        label: 'Account Email',
        type: 'email',
        required_when: {
          checkout_choice: 'own_account'
        }
      });

      checkoutFields.push({
        name: 'account_password',
        label: 'Account Password',
        type: 'password',
        required_when: {
          checkout_choice: 'own_account'
        }
      });
    }

    const checkoutRequirements = {
      flow: checkoutFlow,
      fields: checkoutFields,
      requires_option: formattedOptions.length > 0,
      fulfillment: 'manual'
    };


    return res.status(200).json({
      success: true,
      data: {
        id: Number(product.id),
        name: product.name,
        category: product.main_category,
        subcategory: product.sub_category,
        image: product.image || null,
        price: finalPrice(dealerPrice),
        currency: 'USD',
        options: formattedOptions,
        checkout: checkoutRequirements,
        availability: outOfStock
          ? 'out_of_stock'
          : 'available'
      }
    });

  } catch (error) {
    console.error('Reseller product details error:', error);

    return res.status(503).json({
      success: false,
      error: 'PRODUCT_DETAILS_UNAVAILABLE',
      message: 'Product details are temporarily unavailable.'
    });
  }
});



/**
 * AK CELL RESELLER API V1
 * POST /api/v1/orders
 *
 * Manual fulfillment only.
 * Atomic debit + order + transaction + idempotency.
 * Telegram notification after successful commit.
 */

app.post('/api/v1/orders', authenticateResellerApi, async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const userId = req.resellerApi.userId;
  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_REQUEST'
    });
  }

  const rawKey = req.get('Idempotency-Key') || '';

  if (!/^[A-Za-z0-9_-]{8,55}$/.test(rawKey)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key must contain 8-55 valid characters.'
    });
  }

  const idemKey = crypto
    .createHash('sha256')
    .update(`akcell:reseller-api:v1:${rawKey}`)
    .digest('hex');

  const productId = Number(body.product_id);

  const optionId = body.option_id == null
    ? null
    : Number(body.option_id);

  if (
    !Number.isSafeInteger(productId) ||
    productId <= 0 ||
    (
      optionId !== null &&
      (!Number.isSafeInteger(optionId) || optionId <= 0)
    )
  ) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_PRODUCT_OR_OPTION'
    });
  }

  const permittedFields = [
    'product_id',
    'option_id',
    'player_id',
    'checkout_choice',
    'account_email',
    'account_password'
  ];

  if (
    Object.keys(body).some(
      key => !permittedFields.includes(key)
    )
  ) {
    return res.status(400).json({
      success: false,
      error: 'UNSUPPORTED_FIELDS'
    });
  }

  function cleanField(value, max = 255) {
    if (value == null) return '';
    if (typeof value !== 'string') return null;

    const result = value.trim();

    if (result.length > max || /[\r\n|]/.test(result)) {
      return null;
    }

    return result;
  }

  const playerId = cleanField(body.player_id);
  const choice = cleanField(body.checkout_choice, 40);
  const email = cleanField(body.account_email);
  const password = cleanField(body.account_password, 255);

  if ([playerId, choice, email, password].includes(null)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_CHECKOUT_FIELDS'
    });
  }

  // Same idempotency key must always represent
  // the exact same canonical request.
  const requestFingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      product_id: productId,
      option_id: optionId,
      player_id: playerId,
      checkout_choice: choice,
      account_email: email,
      account_password: password
    }))
    .digest('hex');

  let conn;
  let transactionStarted = false;
  let committed = false;

  // Notification data is populated only for a new order.
  let telegramOrder = null;

  try {
    conn = await promisePool.getConnection();

    await conn.beginTransaction();
    transactionStarted = true;

    // ==========================================
    // 1. Lock user
    // ==========================================

    const [[user]] = await conn.query(
      `SELECT *
       FROM users
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [userId]
    );

    if (!user || Number(user.api_enabled) !== 1) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(403).json({
        success: false,
        error: 'API_ACCESS_DISABLED'
      });
    }

    // ==========================================
    // 2. Verify active API key
    // ==========================================

    const [[activeKey]] = await conn.query(
      `SELECT id
       FROM reseller_api_keys
       WHERE id = ?
         AND user_id = ?
         AND is_active = 1
       LIMIT 1`,
      [req.resellerApi.keyId, userId]
    );

    if (!activeKey) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(401).json({
        success: false,
        error: 'INVALID_API_KEY'
      });
    }

    // ==========================================
    // 3. Idempotency replay protection
    // ==========================================

    const [[existing]] = await conn.query(
      `SELECT order_id, response_json
       FROM idempotency_keys
       WHERE user_id = ?
         AND idem_key = ?
       LIMIT 1
       FOR UPDATE`,
      [userId, idemKey]
    );

    if (existing) {
      let stored = null;

      try {
        stored = JSON.parse(existing.response_json);
      } catch (_) {}

      await conn.rollback();
      transactionStarted = false;

      if (
        !stored ||
        !stored.fingerprint ||
        !stored.response
      ) {
        return res.status(409).json({
          success: false,
          error: 'IDEMPOTENCY_CONFLICT'
        });
      }

      if (stored.fingerprint !== requestFingerprint) {
        return res.status(409).json({
          success: false,
          error: 'IDEMPOTENCY_KEY_REUSED'
        });
      }

      // Important:
      // No new order, debit, or Telegram notification.
      return res.status(200).json({
        ...stored.response,
        idempotent_replay: true
      });
    }

    // ==========================================
    // 4. Validate product
    // ==========================================

    const [[product]] = await conn.query(
      `SELECT *
       FROM products
       WHERE id = ?
         AND active = 1
         AND api_enabled = 1
       LIMIT 1`,
      [productId]
    );

    if (
      !product ||
      Number(product.is_out_of_stock) === 1
    ) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(404).json({
        success: false,
        error: 'PRODUCT_UNAVAILABLE'
      });
    }

    const [options] = await conn.query(
      `SELECT *
       FROM product_checkout_options
       WHERE product_id = ?
         AND is_active = 1
       ORDER BY sort_order ASC, id ASC`,
      [productId]
    );

    let selectedOption = null;
    let basePrice;

    if (options.length) {
      selectedOption = options.find(
        option => Number(option.id) === optionId
      );

      if (!selectedOption) {
        await conn.rollback();
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          error: 'OPTION_REQUIRED_OR_INVALID'
        });
      }

      basePrice = getLocalOptionPriceForUser(
        selectedOption,
        product,
        user
      );
    } else {
      if (optionId !== null) {
        await conn.rollback();
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          error: 'OPTION_NOT_SUPPORTED'
        });
      }

      basePrice = getLocalProductPriceForUser(
        product,
        user
      );
    }

    // ==========================================
    // 5. Validate checkout requirements
    // ==========================================

    const flow = String(
      product.checkout_flow || 'player_id'
    ).trim().toLowerCase();

    const details = [];

    if (selectedOption) {
      details.push(
        `Option: ${selectedOption.option_label}` +
        (
          selectedOption.option_value
            ? ` (${selectedOption.option_value})`
            : ''
        )
      );
    }

    if (flow === 'player_id') {
      if (
        Number(product.requires_player_id) === 1 &&
        !playerId
      ) {
        await conn.rollback();
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          error: 'PLAYER_ID_REQUIRED'
        });
      }

      if (playerId) {
        details.push(
          `${product.player_id_label || 'Player ID'}: ${playerId}`
        );
      }

    } else if (flow === 'account_choice') {
      const safeChoice = choice || 'own_account';

      if (
        !['own_account', 'account_from_us']
          .includes(safeChoice)
      ) {
        await conn.rollback();
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          error: 'INVALID_CHECKOUT_CHOICE'
        });
      }

      if (safeChoice === 'own_account') {
        if (!email || !password) {
          await conn.rollback();
          transactionStarted = false;

          return res.status(400).json({
            success: false,
            error: 'ACCOUNT_CREDENTIALS_REQUIRED',
            message: 'Account email and password are required.'
          });
        }

        details.push(
          'Checkout Choice: Use my own account'
        );
        details.push(`Account Email: ${email}`);
        details.push(`Account Password: ${password}`);

      } else {
        details.push(
          'Checkout Choice: Account from us'
        );
      }

    } else if (flow === 'no_details') {
      details.push(
        'Checkout: Buy now only — no customer details required.'
      );

    } else {
      await conn.rollback();
      transactionStarted = false;

      return res.status(422).json({
        success: false,
        error: 'UNSUPPORTED_CHECKOUT_FLOW'
      });
    }

    // ==========================================
    // 6. Calculate final price
    // ==========================================

    const discountRaw = Number(
      user.discount_percent || 0
    );

    const discount = Number.isFinite(discountRaw)
      ? Math.min(Math.max(discountRaw, 0), 100)
      : 0;

    const price = Number(
      (
        Number(basePrice) *
        (1 - discount / 100)
      ).toFixed(2)
    );

    if (!Number.isFinite(price) || price <= 0) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(422).json({
        success: false,
        error: 'INVALID_PRICE'
      });
    }

    // ==========================================
    // 7. Atomic balance debit
    // ==========================================

    const [debit] = await conn.query(
      `UPDATE users
       SET balance = balance - ?
       WHERE id = ?
         AND balance >= ?`,
      [price, userId, price]
    );

    if (debit.affectedRows !== 1) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(402).json({
        success: false,
        error: 'INSUFFICIENT_BALANCE'
      });
    }

    // ==========================================
    // 8. Create order
    // ==========================================

    const orderName = selectedOption
      ? `${product.name} - ${selectedOption.option_label}`
      : product.name;

    const [created] = await conn.query(
      `INSERT INTO orders
       (
         userId,
         productName,
         price,
         purchaseDate,
         order_details,
         status,
         product_id,
         source,
         fulfillment_mode,
         order_channel
       )
       VALUES (
         ?, ?, ?, NOW(), ?, 'Waiting', ?,
         'sql', 'manual', 'reseller_api'
       )`,
      [
        userId,
        orderName,
        price,
        details.join(' | ') || 'No checkout details',
        productId
      ]
    );

    const orderId = created.insertId;

    // ==========================================
    // 9. Record financial transaction
    // ==========================================

    await conn.query(
      `INSERT INTO transactions
       (user_id, order_id, type, amount, reason)
       VALUES (?, ?, 'debit', ?, ?)`,
      [
        userId,
        orderId,
        price,
        `Reseller API purchase #${orderId}`
      ]
    );

    // ==========================================
    // 10. Internal customer notification
    // ==========================================

    await conn.query(
      `INSERT INTO notifications
       (user_id, message, created_at, is_read)
       VALUES (?, ?, NOW(), 0)`,
      [
        userId,
        `تم استلام طلب Reseller API رقم #${orderId} بنجاح.`
      ]
    );

    // ==========================================
    // 11. Build API response
    // ==========================================

    const response = {
      success: true,
      data: {
        order_id: orderId,
        product_id: productId,
        product_name: orderName,
        price,
        currency: 'USD',
        status: 'pending',
        fulfillment: 'manual'
      }
    };

    // ==========================================
    // 12. Save idempotency result
    // ==========================================

    await conn.query(
      `INSERT INTO idempotency_keys
       (user_id, idem_key, order_id, response_json)
       VALUES (?, ?, ?, ?)`,
      [
        userId,
        idemKey,
        orderId,
        JSON.stringify({
          fingerprint: requestFingerprint,
          response
        })
      ]
    );

    // ==========================================
    // 13. Prepare Telegram notification
    // ==========================================

    telegramOrder = {
      orderId,
      userId,
      username: String(
        user.username || req.resellerApi.username || userId
      ),
      productName: orderName,
      price
    };

    // ==========================================
    // 14. Commit database transaction
    // ==========================================

    await conn.commit();

    transactionStarted = false;
    committed = true;

    console.log(
      `✅ Reseller API order #${orderId} committed.`
    );

    // ==========================================
    // 15. Notify admin AFTER successful commit
    // ==========================================

    if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
      const escapeTelegramHtml = value =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      const message =
        `🆕 <b>طلب جديد عبر Reseller API</b>\n\n` +
        `🧾 <b>رقم الطلب:</b> #${telegramOrder.orderId}\n` +
        `👤 <b>الموزّع:</b> ${escapeTelegramHtml(telegramOrder.username)}\n` +
        `🆔 <b>User ID:</b> ${telegramOrder.userId}\n` +
        `🛍️ <b>المنتج:</b> ${escapeTelegramHtml(telegramOrder.productName)}\n` +
        `💰 <b>السعر:</b> $${telegramOrder.price.toFixed(2)}\n` +
        `📌 <b>الحالة:</b> Waiting\n` +
        `🔗 <b>المصدر:</b> Reseller API`;

      // Fire-and-forget:
      // Telegram cannot delay or reverse a committed order.
      try {
        Promise.resolve(
          sendTelegramMessage(
            process.env.ADMIN_TELEGRAM_CHAT_ID,
            message,
            process.env.TELEGRAM_BOT_TOKEN,
            {
              parseMode: 'HTML',
              timeoutMs: 15000
            }
          )
        ).catch(error => {
          console.error(
            `⚠️ Telegram notification failed for API order #${orderId}:`,
            error.message
          );
        });
      } catch (error) {
        console.error(
          `⚠️ Telegram notification error for API order #${orderId}:`,
          error.message
        );
      }
    } else {
      console.warn(
        `⚠️ API order #${orderId}: ADMIN_TELEGRAM_CHAT_ID not configured.`
      );
    }

    // ==========================================
    // 16. Return successful API response
    // ==========================================

    return res.status(201).json(response);

  } catch (error) {
    if (conn && transactionStarted) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error(
          'Reseller order rollback failed:',
          rollbackError
        );
      }
    }

    console.error(
      'Reseller order creation error:',
      error
    );

    // Defensive handling:
    // Never report a committed order as a failed purchase.
    if (committed && telegramOrder) {
      return res.status(201).json({
        success: true,
        data: {
          order_id: telegramOrder.orderId,
          product_id: productId,
          product_name: telegramOrder.productName,
          price: telegramOrder.price,
          currency: 'USD',
          status: 'pending',
          fulfillment: 'manual'
        }
      });
    }

    return res.status(503).json({
      success: false,
      error: 'ORDER_CREATION_UNAVAILABLE',
      message:
        'Order could not be confirmed. Retry using the same Idempotency-Key.'
    });

  } finally {
    if (conn) {
      conn.release();
    }
  }
});



/**
 * AK CELL RESELLER API V1
 * GET /api/v1/orders/:id
 *
 * Read-only order tracking.
 * A reseller can only access their own API orders.
 */

app.get('/api/v1/orders/:id', authenticateResellerApi, async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const orderId = Number(req.params.id);

  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_ORDER_ID',
      message: 'Invalid order ID.'
    });
  }

  try {
    const userId = req.resellerApi.userId;

    const [[order]] = await promisePool.query(
      `
      SELECT
        id,
        product_id,
        productName,
        price,
        purchaseDate,
        status,
        admin_reply,
        fulfillment_mode
      FROM orders
      WHERE id = ?
        AND userId = ?
        AND order_channel = 'reseller_api'
      LIMIT 1
      `,
      [orderId, userId]
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'ORDER_NOT_FOUND',
        message: 'Order not found.'
      });
    }

    const statusMap = {
      'Waiting': 'pending',
      'In progress': 'processing',
      'Accepted': 'completed',
      'Partial': 'partial',
      'Rejected': 'rejected'
    };

    return res.status(200).json({
      success: true,
      data: {
        order_id: Number(order.id),
        product_id: order.product_id,
        product_name: order.productName,
        price: Number(order.price),
        currency: 'USD',
        status: statusMap[order.status] || 'unknown',
        fulfillment: order.fulfillment_mode,
        admin_reply: order.admin_reply,
        created_at: order.purchaseDate
      }
    });

  } catch (error) {
    console.error('Reseller order tracking error:', error);

    return res.status(503).json({
      success: false,
      error: 'ORDER_TRACKING_UNAVAILABLE',
      message: 'Order tracking is temporarily unavailable.'
    });
  }
});



/**
 * AK CELL RESELLER API V1
 * GET /api/v1/orders
 *
 * Read-only order list with pagination
 * and optional status filtering.
 */

app.get('/api/v1/orders', authenticateResellerApi, async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const parsePositiveInteger = (value, fallback, max) => {
    if (value === undefined) return fallback;

    if (
      typeof value !== 'string' ||
      !/^[1-9]\d*$/.test(value)
    ) return null;

    const number = Number(value);

    if (!Number.isSafeInteger(number) || number > max) {
      return null;
    }

    return number;
  };

  const page = parsePositiveInteger(req.query.page, 1, 1000000);
  const limit = parsePositiveInteger(req.query.limit, 20, 100);

  if (page === null || limit === null) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_PAGINATION'
    });
  }

  const statusMap = {
    Waiting: 'pending',
    'In progress': 'processing',
    Accepted: 'completed',
    Partial: 'partial',
    Rejected: 'rejected'
  };

  const reverseStatusMap = {
    pending: 'Waiting',
    processing: 'In progress',
    completed: 'Accepted',
    partial: 'Partial',
    rejected: 'Rejected'
  };

  const rawStatus = req.query.status;

  if (
    rawStatus !== undefined &&
    (
      typeof rawStatus !== 'string' ||
      !Object.hasOwn(reverseStatusMap, rawStatus)
    )
  ) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_STATUS'
    });
  }

  const offset = (page - 1) * limit;

  if (!Number.isSafeInteger(offset)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_PAGINATION'
    });
  }

  try {
    const userId = req.resellerApi.userId;

    let whereSql = `
      WHERE userId = ?
        AND order_channel = 'reseller_api'
    `;

    const params = [userId];

    if (rawStatus !== undefined) {
      whereSql += ' AND status = ?';
      params.push(reverseStatusMap[rawStatus]);
    }

    const [[countRow]] = await promisePool.query(
      `SELECT COUNT(*) AS total
       FROM orders
       ${whereSql}`,
      params
    );

    const total = Number(countRow.total);

    const [orders] = await promisePool.query(
      `
      SELECT
        id,
        product_id,
        productName,
        price,
        purchaseDate,
        status,
        admin_reply,
        fulfillment_mode
      FROM orders
      ${whereSql}
      ORDER BY purchaseDate DESC, id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    const data = orders.map(order => ({
      order_id: Number(order.id),
      product_id: order.product_id,
      product_name: order.productName,
      price: Number(order.price),
      currency: 'USD',
      status: statusMap[order.status] || 'unknown',
      fulfillment: order.fulfillment_mode,
      admin_reply: order.admin_reply,
      created_at: order.purchaseDate
    }));

    return res.status(200).json({
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
        has_next_page: page * limit < total
      }
    });

  } catch (error) {
    console.error('Reseller orders list error:', error);

    return res.status(503).json({
      success: false,
      error: 'ORDERS_LIST_UNAVAILABLE',
      message: 'Order list is temporarily unavailable.'
    });
  }
});





// ==========================================
// DEVELOPER CENTER - CSRF PROTECTION
// ==========================================

function developerCsrfToken(req, res, next) {
  if (!req.session.developerCsrfToken) {
    req.session.developerCsrfToken =
      crypto.randomBytes(32).toString('hex');
  }

  res.locals.developerCsrfToken =
    req.session.developerCsrfToken;

  next();
}

function verifyDeveloperCsrf(req, res, next) {
  const expected = req.session?.developerCsrfToken;
  const provided = req.body?._csrf;

  if (
    typeof expected !== 'string' ||
    typeof provided !== 'string' ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    !/^[a-f0-9]{64}$/.test(provided)
  ) {
    return res.status(403).send(
      'Invalid security token. Please refresh the Developer Center.'
    );
  }

  const valid = crypto.timingSafeEqual(
    Buffer.from(expected, 'hex'),
    Buffer.from(provided, 'hex')
  );

  if (!valid) {
    return res.status(403).send(
      'Invalid security token. Please refresh the Developer Center.'
    );
  }

  next();
}

const {
  getFiveSimProfile,
  getCountries,
  getProducts,
  getPrices,

  buyFiveSimActivation,
  getFiveSimOrder,
  finishFiveSimOrder,
  cancelFiveSimOrder,
  banFiveSimOrder,
} = require('./services/fivesim');

// Middleware to refresh user data from DB on every request
app.use((req, res, next) => {
    // Check if a user is logged in
    if (req.session.user) {
        const sql = "SELECT * FROM users WHERE id = ?";
        db.query(sql, [req.session.user.id], (err, results) => {
            if (err) {
                console.error(err);
                return next(); // Continue even if there's an error
            }
            if (results.length > 0) {
                // Update the session with the latest data from the database
                req.session.user = results[0]; 
            }
            next(); // Continue to the requested route
        });
    } else {
        next(); // If no user is logged in, just continue
    }
});

app.use(async (req, res, next) => {
  // user متوفر لكل الصفحات
  res.locals.user = req.session.user || null;

  // defaults (حتى ما يطلع undefined بالـ EJS)
  res.locals.pendingBalanceRequestsCount = 0;      // للأدمن (كل الموقع)
  res.locals.pendingBalanceCount = 0;              // للمستخدم (طلباته هو)
  res.locals.unreadCount = 0;                      // إذا بدك (notifications)

  try {
    // إذا المستخدم مسجّل دخول
    if (req.session.user?.id) {
      const userId = req.session.user.id;

      // ✅ unread notifications للمستخدم + pending balance requests للمستخدم
      // (إذا ما بدك notifications شيل أول SELECT)
      const [[rowUser]] = await promisePool.query(
        `
        SELECT
          (SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = FALSE) AS unreadCount,
          (SELECT COUNT(*) FROM balance_requests WHERE user_id = ? AND status = 'pending') AS pendingBalanceCount
        `,
        [userId, userId]
      );

      res.locals.unreadCount = Number(rowUser?.unreadCount || 0);
      res.locals.pendingBalanceCount = Number(rowUser?.pendingBalanceCount || 0);
    }

    // ✅ عداد الأدمن (كل الطلبات pending)
    if (req.session.user?.role === 'admin') {
      const [[rowAdmin]] = await promisePool.query(
        `SELECT COUNT(*) AS cnt FROM balance_requests WHERE status = 'pending'`
      );
      res.locals.pendingBalanceRequestsCount = Number(rowAdmin?.cnt || 0);
    }
  } catch (err) {
    console.error("❌ locals middleware error:", err);
  }

  next();
});



const { isMaintenance, MAINT_START, MAINT_END, MAINT_TZ } = require('./utils/maintenance');

// مسارات/طلبات بنستثنيها من الصيانة (صحة، ستاتيك، أدمن اختياري)
const EXEMPT = [
  /^\/healthz$/,
  /^\/css\//, /^\/js\//, /^\/images\//, /^\/assets\//,
  /^\/favicon\.ico$/,
  // إذا بدك تسمح للأدمن يفتح دايمًا، فعّل هالسطر:
   /^\/admin/,
];

app.use((req, res, next) => {
  if (EXEMPT.some(rx => rx.test(req.path))) return next();

  if (isMaintenance()) {
    // لو طلب JSON أو XHR رجّع JSON 503
    const wantsJSON =
      req.xhr ||
      req.headers.accept?.includes('application/json') ||
      req.path.startsWith('/api');

    if (wantsJSON) {
      return res.status(503).json({
        success: false,
        message: 'Service under scheduled maintenance. Please try again later.',
        maintenance: { tz: MAINT_TZ, fromHour: MAINT_START, toHour: MAINT_END }
      });
    }

    // صفحة صيانة جميلة
    return res.status(503).render('maintenance', {
      tz: MAINT_TZ,
      fromHour: MAINT_START.toString().padStart(2, '0') + ':00',
      toHour: MAINT_END.toString().padStart(2, '0') + ':00'
    });
  }

  next();
});

function getUserEffectiveDiscount(user) {
  if (!user) return 0;

  // ✅ VIP manual discount إذا موجود
  const manual = Number(user.discount_percent || 0);
  if (Number.isFinite(manual) && manual > 0) return manual;

  // ✅ غير هيك خصم حسب level
  const level = Number(user.level || 1);
  if (level === 2) return 2;
  if (level === 3) return 4;
  if (level === 4) return 6;
  if (level >= 5) return 8;

  return 0;
}




// =============================================
//                  PAGE ROUTES
// =============================================

// --- الصفحة الرئيسية ---
app.get('/', (req, res) => {
  try {
    const user = req.session?.user || null;

    // التحقق من إذا تم تسجيل الدخول للتو
    const justLoggedIn = req.session?.justLoggedIn || false;
    if (req.session) req.session.justLoggedIn = false;

    // عرض التنبيه فقط إذا تم تسجيل الدخول حديثاً ولا يوجد telegram_chat_id
    const showTelegramToast = justLoggedIn && user && !user.telegram_chat_id;

    console.log("✅ Rendering home page...");
    res.render('index', { user, showTelegramToast });
  } catch (error) {
    console.error("🔥 Error rendering /:", error);
    res.status(500).send("Error rendering home page");
  }
});
app.get('/transactions', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  const qStr  = (req.query.q || '').toString().trim().slice(0, 60);
  const typeQ = (req.query.type || '').toString().trim().toLowerCase();
  const page  = Math.max(parseInt(req.query.page || '1', 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit || '20', 10) || 20, 10), 100);
  const offset = (page - 1) * limit;

  try {
    // 🔎 1) اكتشف الأعمدة الموجودة بجدول transactions
    const [cols] = await promisePool.query(`SHOW COLUMNS FROM transactions`);
    const colNames = new Set(cols.map(c => c.Field));

    // user column (user_id أو userId)
    const userCol = colNames.has('user_id') ? 'user_id' : (colNames.has('userId') ? 'userId' : null);
    if (!userCol) throw new Error('transactions table missing user_id/userId column');

    // date column (حسب الموجود عندك)
    const dateCandidates = ['date', 'createdAt', 'created_at', 'time', 'timestamp'];
    const dateCol = dateCandidates.find(c => colNames.has(c));
    if (!dateCol) throw new Error('transactions table missing a date column (date/createdAt/...)');

    // 🔎 2) Filters
    const where = [`${userCol} = ?`];
    const params = [userId];

    if (typeQ && colNames.has('type') && ['debit', 'credit', 'refund'].includes(typeQ)) {
      if (typeQ === 'refund') {
        where.push(`(LOWER(type) = 'refund' OR LOWER(reason) LIKE '%refund%')`);
      } else {
        where.push(`LOWER(type) = ?`);
        params.push(typeQ);
      }
    }

    if (qStr && colNames.has('reason')) {
      where.push(`LOWER(reason) LIKE ?`);
      params.push(`%${qStr.toLowerCase()}%`);
    }

    const whereSql = `WHERE ${where.join(' AND ')}`;

    // 🔢 3) Count
    const [countRows] = await promisePool.query(
      `SELECT COUNT(*) AS c FROM transactions ${whereSql}`,
      params
    );
    const total = Number(countRows?.[0]?.c || 0);
    const pages = Math.max(1, Math.ceil(total / limit));

    // 📄 4) List (مهم: alias للتاريخ إلى tx_date)
    const listSql = `
      SELECT
        ${colNames.has('id') ? 'id,' : ''}
        ${colNames.has('type') ? 'type,' : `'debit' AS type,`}
        ${colNames.has('amount') ? 'amount,' : '0 AS amount,'}
        ${colNames.has('reason') ? 'reason,' : "'' AS reason,"}
        ${dateCol} AS tx_date
      FROM transactions
      ${whereSql}
      ORDER BY ${dateCol} DESC
      LIMIT ? OFFSET ?
    `;
    const [rows] = await promisePool.query(listSql, [...params, limit, offset]);

    return res.render('transactions', {
      user: req.session.user || null,
      transactions: rows,
      meta: { total, page, pages, limit, q: qStr, type: typeQ }
    });

  } catch (err) {
    console.error('❌ GET /transactions error:', err);
    return res.status(500).send(`<pre>${String(err?.message || err)}</pre>`);
  }
});

// ✅ My Balance page
app.get('/my-balance', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  try {
    // ✅ آخر بيانات المستخدم (رصيد/level/discount/total_spent)
    const [[userRow]] = await promisePool.query(
      `SELECT id, username, balance, level, discount_percent, total_spent
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    );

    // ✅ طلبات التعبئة للمستخدم
    const [requests] = await promisePool.query(
      `SELECT id, amount, currency, proof_image, status, admin_note, created_at
       FROM balance_requests
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 200`,
      [userId]
    );

    // ✅ Stats صغيرة للواجهة
    const stats = requests.reduce((acc, r) => {
      const amt = Number(r.amount || 0);
      acc.total++;
      acc.byStatus[r.status] = (acc.byStatus[r.status] || 0) + 1;
      if (r.status === 'approved') acc.approvedSum += amt;
      if (r.status === 'pending') acc.pendingSum += amt;
      return acc;
    }, { total: 0, approvedSum: 0, pendingSum: 0, byStatus: {} });

    return res.render('my-balance', {
      user: userRow || req.session.user,
      requests,
      stats
    });

  } catch (err) {
    console.error('❌ GET /my-balance error:', err);
    return res.status(500).send('Server error');
  }
});

app.get('/admin/balance-requests', checkAdmin, adminBalanceCsrfToken, async (req, res) => {
  const status = (req.query.status || '').trim(); // pending / approved / rejected

  try {
    const params = [];
    let where = '';

    if (['pending', 'approved', 'rejected'].includes(status)) {
      where = 'WHERE br.status = ?';
      params.push(status);
    }

    const [requests] = await promisePool.query(
      `
      SELECT br.*, u.username
      FROM balance_requests br
      JOIN users u ON u.id = br.user_id
      ${where}
      ORDER BY br.id DESC
      LIMIT 500
      `,
      params
    );

    res.render('admin-balance-requests', { requests, statusFilter: status });
  } catch (err) {
    console.error("GET /admin/balance-requests:", err);
    res.status(500).send("Server error");
  }
});



// ==========================================
// AK CELL RESELLER API - DEVELOPER CENTER
// ==========================================
app.get('/developer', checkDeveloperAccess, developerCsrfToken, async (req, res) => {
  try {
    const userId = Number(req.session.user.id);

    // =====================================
    // Get Developer Account
    // =====================================
    const [[developer]] = await promisePool.query(
      `
        SELECT
          id,
          username,
          email,
          level,
          balance,
          api_enabled
        FROM users
        WHERE id = ?
          AND api_enabled = 1
        LIMIT 1
      `,
      [userId]
    );

    if (!developer) {
      return res.status(403).send(
        'Developer access denied.'
      );
    }

    // =====================================
    // Get Developer API Keys
    // =====================================
    const [apiKeys] = await promisePool.query(
      `
        SELECT
          id,
          key_name,
          key_prefix,
          is_active,
          created_at,
          last_used_at,
          revoked_at
        FROM reseller_api_keys
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT 100
      `,
      [userId]
    );

    // =====================================
    // Render Developer Center
    // =====================================
    res.set('Cache-Control', 'no-store');

    return res.render('developer', {
      user: developer,
      developer,
      apiKeys,
      activeKeysCount: apiKeys.filter(
        key => Number(key.is_active) === 1
      ).length
    });

  } catch (error) {
    console.error(
      '❌ Developer Center error:',
      error
    );

    return res.status(500).send(
      'Developer Center unavailable.'
    );
  }
});

// ==========================================
// AK CELL RESELLER API - KEY MANAGEMENT
// ==========================================


app.post(
  '/developer/keys/create',
  checkDeveloperAccess,
  verifyDeveloperCsrf,
  async (req, res) => {
    const userId = Number(req.session.user.id);
    let conn = null;
    let transactionStarted = false;
    let committed = false;

    // Prevent duplicate submissions from the same browser session.
    // This token is consumed before any database write.
    const submittedToken = String(req.body._csrf || '');
    const sessionToken = req.session.developerCsrfToken;

    res.set({
      'Cache-Control': 'no-store, no-cache, private, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    });

    try {
      const keyName =
        String(req.body.key_name || 'Default API Key')
          .trim()
          .slice(0, 100) || 'Default API Key';

      // Generate a fresh key and render its page before committing.
      const rawKey =
        'akc_live_' +
        crypto.randomBytes(32).toString('hex');

      const keyHash = crypto
        .createHash('sha256')
        .update(rawKey)
        .digest('hex');

      const keyPrefix = rawKey.slice(0, 16);

      // Pre-render before writing the key to the database.
      const html = await new Promise((resolve, reject) => {
        res.render(
          'developer-key-created',
          {
            user: req.session.user,
            rawKey,
            keyName
          },
          (error, renderedHtml) => {
            if (error) return reject(error);
            resolve(renderedHtml);
          }
        );
      });

      conn = await promisePool.getConnection();
      await conn.beginTransaction();
      transactionStarted = true;

      // Serialize key creation for this account.
      const [[developer]] = await conn.query(
        `SELECT id, api_enabled
         FROM users
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [userId]
      );

      if (!developer || Number(developer.api_enabled) !== 1) {
        await conn.rollback();
        transactionStarted = false;
        return res.status(403).send('Developer API access denied.');
      }

      const [[countRow]] = await conn.query(
        `SELECT COUNT(*) AS total
         FROM reseller_api_keys
         WHERE user_id = ?
           AND is_active = 1`,
        [userId]
      );

      if (Number(countRow.total) >= 5) {
        await conn.rollback();
        transactionStarted = false;
        return res.status(409).send(
          'Maximum 5 active API keys allowed.'
        );
      }

      // Prevent a repeated request using the same CSRF token.
      // This is an additional database-backed replay guard.
      const requestHash = crypto
        .createHash('sha256')
        .update('developer-key-create:' + submittedToken)
        .digest('hex');

      // The replay guard is scoped to this user's session token.
      // It is stored as a separate record in the session, not in the key table.
      if (
        req.session.lastDeveloperKeyCreateToken === requestHash
      ) {
        await conn.rollback();
        transactionStarted = false;
        return res.status(409).send(
          'This key creation request was already submitted. Refresh the Developer Center.'
        );
      }

      await conn.query(
        `INSERT INTO reseller_api_keys
          (user_id, key_name, key_prefix, key_hash, is_active)
         VALUES (?, ?, ?, ?, 1)`,
        [userId, keyName, keyPrefix, keyHash]
      );

      await conn.commit();
      transactionStarted = false;
      committed = true;

      // Record the last completed submission.
      req.session.lastDeveloperKeyCreateToken = requestHash;

      // Rotate the CSRF token for the next operation.
      req.session.developerCsrfToken =
        crypto.randomBytes(32).toString('hex');

      // Persist the session before delivering the response.
      await new Promise((resolve, reject) => {
        req.session.save(error => {
          if (error) return reject(error);
          resolve();
        });
      });

      return res.status(201).send(html);

    } catch (error) {
      if (conn && transactionStarted) {
        try {
          await conn.rollback();
        } catch (rollbackError) {
          console.error(
            'API key rollback error:',
            rollbackError
          );
        }
      }

      console.error('API key creation error:', error);

      if (committed) {
        return res.status(500).send(
          'The key may have been created, but its display failed. Please revoke the newly created key from Developer Center and generate another.'
        );
      }

      return res.status(500).send(
        'Failed to create API key.'
      );
    } finally {
      if (conn) conn.release();
    }
  }
);


// Revoke an API key
app.post('/developer/keys/:id/revoke', checkDeveloperAccess, verifyDeveloperCsrf, async (req, res) => {
  try {
    const userId = Number(req.session.user.id);
    const keyId = Number(req.params.id);

    if (!Number.isSafeInteger(keyId) || keyId <= 0) {
      return res.status(400).send('Invalid API key ID.');
    }

    await promisePool.query(
      `UPDATE reseller_api_keys
       SET is_active = 0,
           revoked_at = NOW()
       WHERE id = ?
         AND user_id = ?
         AND is_active = 1`,
      [keyId, userId]
    );

    return res.redirect('/developer');

  } catch (error) {
    console.error('❌ API key revoke error:', error);
    return res.status(500).send('Failed to revoke API key.');
  }
});



app.get('/test', (req, res) => {
  res.send("Test is working ✅");
});


app.get(
  '/virtual-numbers/checkout/:id',
  checkAuth,
  async (req, res) => {
    const storeItemId = Number(req.params.id);
    const userId = Number(req.session.user?.id);

    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0'
    });

    if (
      !Number.isInteger(storeItemId) ||
      storeItemId <= 0
    ) {
      return res.status(400).send(
        'Invalid virtual number service.'
      );
    }

    if (
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.redirect('/login');
    }

    try {
      const [[row]] = await promisePool.query(
        `
        SELECT
          fsi.id,
          fsi.country_id,
          fsi.service_id,
          fsi.custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,

          fc.code AS country_code,
          fc.iso AS country_iso,
          fc.prefix AS country_prefix,

          COALESCE(
            NULLIF(TRIM(fc.custom_name), ''),
            fc.code
          ) AS country_name,

          fs.product_code,

          COALESCE(
            NULLIF(TRIM(fsi.custom_name), ''),
            NULLIF(TRIM(fs.custom_name), ''),
            NULLIF(TRIM(fs.provider_name), ''),
            fs.product_code
          ) AS service_name,

          SUM(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
               AND fp.provider_price > 0
              THEN fp.available_count
              ELSE 0
            END
          ) AS available_count,

          COUNT(
            DISTINCT CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
               AND fp.provider_price > 0
              THEN fp.operator_id
              ELSE NULL
            END
          ) AS available_operators

        FROM fivesim_store_items fsi

        INNER JOIN fivesim_countries fc
          ON fc.id = fsi.country_id

        INNER JOIN fivesim_services fs
          ON fs.id = fsi.service_id

        LEFT JOIN fivesim_prices fp
          ON fp.country_id = fsi.country_id
         AND fp.service_id = fsi.service_id

        WHERE fsi.id = ?
          AND fsi.is_active = 1
          AND fsi.sell_price > 0

        GROUP BY
          fsi.id,
          fsi.country_id,
          fsi.service_id,
          fsi.custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,

          fc.code,
          fc.iso,
          fc.prefix,
          fc.custom_name,

          fs.product_code,
          fs.custom_name,
          fs.provider_name

        LIMIT 1
        `,
        [storeItemId]
      );

      if (!row) {
        return res.status(404).send(
          'Virtual number service not found.'
        );
      }

      const available = Math.max(
        0,
        Number(row.available_count || 0)
      );

      if (available <= 0) {
        return res.status(409).send(
          'This virtual number is currently unavailable.'
        );
      }

      const [[userRow]] = await promisePool.query(
        `
        SELECT
          id,
          username,
          email,
          balance
        FROM users
        WHERE id = ?
        LIMIT 1
        `,
        [userId]
      );

      if (!userRow) {
        return res.redirect('/login');
      }

      // =====================================
      // Create and store a fresh idempotency key
      // =====================================

      const idemKey = crypto
        .randomBytes(32)
        .toString('hex');

      if (
        !req.session.fiveSimIdemKeys ||
        typeof req.session.fiveSimIdemKeys !== 'object' ||
        Array.isArray(req.session.fiveSimIdemKeys)
      ) {
        req.session.fiveSimIdemKeys = {};
      }

      req.session.fiveSimIdemKeys[idemKey] = {
        storeItemId,
        createdAt: Date.now()
      };

      // Clean keys older than 1 hour
      for (
        const [key, record]
        of Object.entries(req.session.fiveSimIdemKeys)
      ) {
        const createdAt = Number(
          record?.createdAt || 0
        );

        if (
          !createdAt ||
          Date.now() - createdAt > 60 * 60 * 1000
        ) {
          delete req.session.fiveSimIdemKeys[key];
        }
      }

      // Keep at most 20 active keys in the session
      const activeKeys = Object.keys(
        req.session.fiveSimIdemKeys
      );

      if (activeKeys.length > 20) {
        activeKeys
          .sort((a, b) => {
            const aCreatedAt = Number(
              req.session.fiveSimIdemKeys[a]?.createdAt || 0
            );

            const bCreatedAt = Number(
              req.session.fiveSimIdemKeys[b]?.createdAt || 0
            );

            return aCreatedAt - bCreatedAt;
          })
          .slice(0, activeKeys.length - 20)
          .forEach(key => {
            delete req.session.fiveSimIdemKeys[key];
          });
      }

      const item = {
        id: Number(row.id),

        name: String(
          row.service_name ||
          row.product_code ||
          'Virtual Number'
        ).trim(),

        price: Number(
          row.sell_price || 0
        ),

        serviceImage:
          row.store_image ||
          '/images/placeholder.png',

        description:
          row.checkout_description || '',

        notes:
          row.checkout_notes || '',

        countryName:
          row.country_name ||
          row.country_code,

        countryIso:
          row.country_iso || '',

        countryPrefix:
          row.country_prefix || '',

        serviceCode:
          row.product_code || '',

        selectionMode:
          row.selection_mode || 'balanced',

        minimumRate:
          Number(row.minimum_rate || 0),

        maximumProviderPrice:
          row.maximum_provider_price === null ||
          row.maximum_provider_price === undefined
            ? null
            : Number(row.maximum_provider_price),

        available,

        availableOperators: Math.max(
          0,
          Number(row.available_operators || 0)
        )
      };

      const requestedError = String(
        req.query.error || ''
      ).trim();

      const errorMessages = {
        unavailable:
          'This virtual number is currently unavailable.',

        balance:
          'Your balance is insufficient for this purchase.',

        failed:
          'The number could not be reserved. Please try again.',

        duplicate:
          'This purchase request was already submitted.',

        provider:
          'The provider could not reserve a number. Please try again.',

        server:
          'Unexpected server error. Please try again.'
      };

      return res.render(
        'virtual-number-checkout',
        {
          user: {
            ...req.session.user,
            balance: Number(
              userRow.balance || 0
            )
          },

          item,
          idemKey,

          error:
            errorMessages[requestedError] ||
            null
        }
      );

    } catch (error) {
      console.error(
        '❌ GET /virtual-numbers/checkout/:id:',
        {
          storeItemId,
          userId,
          code: error.code,
          sqlState: error.sqlState,
          message: error.message || error
        }
      );

      return res.status(500).send(
        'Failed to load virtual number checkout.'
      );
    }
  }
);


app.post(
  '/virtual-numbers/buy/:id',
  checkAuth,
  async (req, res) => {
    const storeItemId = Number(req.params.id);
    const userId = Number(req.session.user?.id);

    const submittedIdemKey = String(
      req.body.idem_key || ''
    ).trim();

    const sessionIdemRecord =
      req.session.fiveSimIdemKeys?.[
        submittedIdemKey
      ] || null;

    const sessionStoreItemId = Number(
      sessionIdemRecord?.storeItemId || 0
    );

    const sessionIdemCreatedAt = Number(
      sessionIdemRecord?.createdAt || 0
    );

    const sessionIdemExpired =
      !sessionIdemCreatedAt ||
      Date.now() - sessionIdemCreatedAt >
        60 * 60 * 1000;

    function removeSubmittedIdemKey() {
      if (
        req.session.fiveSimIdemKeys &&
        typeof req.session.fiveSimIdemKeys === 'object'
      ) {
        delete req.session.fiveSimIdemKeys[
          submittedIdemKey
        ];
      }
    }

    if (
      !Number.isInteger(storeItemId) ||
      storeItemId <= 0 ||
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(400).send(
        'Invalid purchase request.'
      );
    }

    // منع تبديل ID الخدمة أو إرسال Token قديم/غير صالح
    if (
      !/^[a-f0-9]{64}$/i.test(
        submittedIdemKey
      ) ||
      !sessionIdemRecord ||
      sessionStoreItemId !== storeItemId ||
      sessionIdemExpired
    ) {
      removeSubmittedIdemKey();

      return res.redirect(
        `/virtual-numbers/checkout/${storeItemId}?error=duplicate`
      );
    }

    /*
     * نستهلك المفتاح فور قبول الطلب.
     * الضغط الثاني على نفس الفورم يُرفض،
     * بينما فتح Checkout جديد يولّد مفتاحًا جديدًا.
     */
    removeSubmittedIdemKey();

    let providerPurchase = null;
    let selectedOffer = null;
    let conn = null;

    try {
      // -----------------------------------------
      // 1) منع معالجة نفس Token مرتين
      // -----------------------------------------

      const [[existingOrder]] = await promisePool.query(
        `
        SELECT id
        FROM orders
        WHERE client_token = ?
        LIMIT 1
        `,
        [submittedIdemKey]
      );

      if (existingOrder) {
        removeSubmittedIdemKey();

        return res.redirect('/my-orders');
      }

      // -----------------------------------------
      // 2) قراءة الخدمة الفعلية من قاعدة البيانات
      // -----------------------------------------

      const [[storeItem]] = await promisePool.query(
        `
        SELECT
          fsi.id,
          fsi.country_id,
          fsi.service_id,
          fsi.custom_name,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,

          fc.code AS country_code,
          fc.custom_name AS country_name,
          fc.iso AS country_iso,

          fs.product_code AS service_code,
          fs.provider_name AS service_name,
          fs.custom_name AS service_custom_name

        FROM fivesim_store_items fsi

        JOIN fivesim_countries fc
          ON fc.id = fsi.country_id

        JOIN fivesim_services fs
          ON fs.id = fsi.service_id

        WHERE fsi.id = ?
          AND fsi.is_active = 1

        LIMIT 1
        `,
        [storeItemId]
      );

      if (!storeItem) {
        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=unavailable`
        );
      }

      const customerPrice = Number(
        storeItem.sell_price || 0
      );

      if (
        !Number.isFinite(customerPrice) ||
        customerPrice <= 0
      ) {
        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=unavailable`
        );
      }

      // -----------------------------------------
      // 3) فحص أولي للرصيد
      // الفحص الذري الحقيقي سيحدث داخل Transaction
      // -----------------------------------------

      const [[userRow]] = await promisePool.query(
        `
        SELECT id, balance
        FROM users
        WHERE id = ?
        LIMIT 1
        `,
        [userId]
      );

      if (
        !userRow ||
        Number(userRow.balance || 0) < customerPrice
      ) {
        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=balance`
        );
      }

      // -----------------------------------------
      // 4) اختيار أفضل عروض داخليًا
      // الزبون لا يرى اسم Operator
      // -----------------------------------------

      const offers = await chooseBestFiveSimOffer({
        countryId: Number(storeItem.country_id),
        serviceId: Number(storeItem.service_id),

        selectionMode:
          storeItem.selection_mode || 'balanced',

        minimumRate: Number(
          storeItem.minimum_rate || 0
        ),

        maximumProviderPrice:
          storeItem.maximum_provider_price === null
            ? null
            : Number(
                storeItem.maximum_provider_price
              )
      });

      if (!Array.isArray(offers) || !offers.length) {
        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=unavailable`
        );
      }

      // -----------------------------------------
      // 5) تجربة الـOperators حسب الترتيب
      // -----------------------------------------

      let lastProviderError = null;

      for (const offer of offers) {
        try {
          const purchase =
            await buyFiveSimActivation({
              country: offer.country_code,
              operator: offer.operator_code,
              product: offer.service_code
            });

          providerPurchase = purchase;
          selectedOffer = offer;

          break;

        } catch (error) {
          lastProviderError = error;

          console.warn(
            '⚠️ 5SIM purchase attempt failed:',
            {
              country: offer.country_code,
              service: offer.service_code,
              operator: offer.operator_code,

              message:
                error?.providerPayload ||
                error?.message ||
                error
            }
          );

          if (
            !isRetryableFiveSimPurchaseError(
              error
            )
          ) {
            throw error;
          }
        }
      }

      if (!providerPurchase || !selectedOffer) {
        console.error(
          '❌ All 5SIM operators failed:',
          lastProviderError?.providerPayload ||
          lastProviderError?.message ||
          lastProviderError
        );

        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=provider`
        );
      }

      const providerOrderId = Number(
        providerPurchase.id
      );

      const phoneNumber = String(
        providerPurchase.phone || ''
      ).trim();

      const providerPrice =
        extractFiveSimProviderPrice(
          providerPurchase,
          selectedOffer.provider_price
        );

      const providerStatus = String(
        providerPurchase.status || 'PENDING'
      ).trim();

      const expiresAt = parseFiveSimDate(
        providerPurchase.expires ||
        providerPurchase.expires_at ||
        providerPurchase.expire
      );

      if (
        !Number.isInteger(providerOrderId) ||
        providerOrderId <= 0 ||
        !phoneNumber
      ) {
        throw new Error(
          `Invalid 5SIM purchase response: ${JSON.stringify(
            providerPurchase
          )}`
        );
      }

      /*
       * حماية من تغيّر سعر المزود لحظة الشراء.
       * لا نكمل الطلب إذا أصبحت التكلفة أعلى من سعر البيع.
       */
      if (
        providerPrice > 0 &&
        providerPrice > customerPrice
      ) {
        try {
          await cancelFiveSimOrder(
            providerOrderId
          );
        } catch (cancelError) {
          console.error(
            '❌ Failed to cancel unprofitable 5SIM order:',
            cancelError.message ||
            cancelError
          );
        }

        providerPurchase = null;

        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=provider`
        );
      }

      // -----------------------------------------
      // 6) Transaction محلية
      // -----------------------------------------

      conn = await promisePool.getConnection();
      await conn.beginTransaction();
      /*
       * فحص الـIdempotency مرة ثانية داخل Transaction.
       * مهم في حال وصل طلبان بنفس اللحظة.
       */
      const [[duplicateInsideTransaction]] =
        await conn.query(
          `
          SELECT id
          FROM orders
          WHERE client_token = ?
          LIMIT 1
          FOR UPDATE
          `,
          [submittedIdemKey]
        );

      if (duplicateInsideTransaction) {
        await conn.rollback();

        try {
          await cancelFiveSimOrder(
            providerOrderId
          );
        } catch (cancelError) {
          console.error(
            '❌ Failed to cancel duplicate 5SIM order:',
            cancelError.message ||
            cancelError
          );
        }

        providerPurchase = null;

        removeSubmittedIdemKey();

        return res.redirect('/my-orders');
      }

      // خصم ذري: ما بينخصم إذا الرصيد تغير وأصبح غير كافٍ
      const [balanceUpdate] = await conn.query(
        `
        UPDATE users
        SET
          balance = balance - ?,
          total_spent =
            COALESCE(total_spent, 0) + ?
        WHERE id = ?
          AND balance >= ?
        `,
        [
          customerPrice,
          customerPrice,
          userId,
          customerPrice
        ]
      );

      if (
        balanceUpdate.affectedRows !== 1
      ) {
        throw Object.assign(
          new Error(
            'Insufficient balance'
          ),
          {
            code: 'FIVESIM_BALANCE'
          }
        );
      }

      const publicServiceName =
        storeItem.custom_name ||
        storeItem.service_custom_name ||
        storeItem.service_name ||
        storeItem.service_code;

      const publicCountryName =
        storeItem.country_name ||
        storeItem.country_code;

      const productName =
        (
          `${publicServiceName} - ` +
          `${publicCountryName}`
        ).slice(0, 255);

      const orderDetails =
        JSON.stringify({
          type: 'virtual_number',

          service:
            storeItem.service_code,

          country:
            storeItem.country_code,

          phone:
            phoneNumber,

          /*
           * Operator لا نعرضه للزبون،
           * لكنه محفوظ داخليًا
           * في fivesim_orders.
           */
          waiting_for_sms: true
        });

      const [orderInsert] =
        await conn.query(
          `
          INSERT INTO orders
            (
              userId,
              productName,
              price,
              purchaseDate,
              order_details,
              status,
              admin_reply,
              product_id,
              is_new,
              provider_order_id,
              provider,
              source,
              client_token,
              fulfillment_mode,
              stock_fallback
            )
          VALUES
            (
              ?,
              ?,
              ?,
              NOW(),
              ?,
              'In progress',
              NULL,
              NULL,
              1,
              ?,
              'fivesim',
              'api',
              ?,
              'manual',
              0
            )
          `,
          [
            userId,

            productName,

            Number(
              customerPrice.toFixed(2)
            ),

            orderDetails,

            String(providerOrderId),

            submittedIdemKey
          ]
        );

      const localOrderId =
        Number(orderInsert.insertId);

      await conn.query(
        `
        INSERT INTO fivesim_orders
          (
            order_id,
            user_id,
            store_item_id,
            provider_order_id,

            country_code,
            service_code,
            operator_code,

            phone_number,
            sms_code,
            sms_text,

            provider_price,
            customer_price,

            status,
            provider_status,
            expires_at,

            refunded,
            refund_amount,
            raw_response,

            created_at,
            updated_at
          )
        VALUES
          (
            ?,
            ?,
            ?,
            ?,

            ?,
            ?,
            ?,

            ?,
            NULL,
            NULL,

            ?,
            ?,

            'pending',
            ?,
            ?,

            0,
            0,
            ?,

            NOW(),
            NOW()
          )
        `,
        [
          localOrderId,
          userId,
          storeItemId,
          providerOrderId,

          storeItem.country_code,
          storeItem.service_code,
          selectedOffer.operator_code,

          phoneNumber,

          Number(
            providerPrice.toFixed(4)
          ),

          Number(
            customerPrice.toFixed(4)
          ),

          providerStatus,
          expiresAt,

          JSON.stringify(
            providerPurchase
          )
        ]
      );

      await conn.query(
        `
        INSERT INTO transactions
          (
            user_id,
            type,
            amount,
            reason
          )
        VALUES
          (
            ?,
            'debit',
            ?,
            ?
          )
        `,
        [
          userId,
          customerPrice,

          `Virtual number order #${localOrderId}`
        ]
      );

      await conn.query(
        `
        INSERT INTO notifications
          (
            user_id,
            message,
            type,
            created_at
          )
        VALUES
          (
            ?,
            ?,
            'order',
            NOW()
          )
        `,
        [
          userId,

          `Your virtual number ${phoneNumber} is ready. Waiting for SMS.`
        ]
      );

      await conn.commit();

      /*
       * بعد نجاح الحفظ المحلي،
       * ما عاد لازم نلغي الطلب عند المزود
       * إذا صار خطأ لاحقًا بإشعار Telegram.
       */
      providerPurchase = null;

      removeSubmittedIdemKey();

      // تحديث المستوى خارج Transaction
      recalcUserLevel(userId).catch(
        (error) => {
          console.error(
            '❌ 5SIM recalcUserLevel error:',
            error.message || error
          );
        }
      );

      // -----------------------------------------
      // Telegram notifications
      // فشل Telegram لا يؤثر على نجاح الطلب
      // -----------------------------------------

      try {
        const [[telegramUser]] =
          await promisePool.query(
            `
            SELECT
              username,
              telegram_chat_id
            FROM users
            WHERE id = ?
            LIMIT 1
            `,
            [userId]
          );

        const telegramChatId =
          telegramUser?.telegram_chat_id;

        const username =
          telegramUser?.username ||
          req.session.user?.username ||
          `User #${userId}`;

        function escapeTelegramHtml(
          value
        ) {
          return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        }

        const safeServiceName =
          escapeTelegramHtml(
            publicServiceName ||
            storeItem.service_code
          );

        const safeCountryName =
          escapeTelegramHtml(
            publicCountryName ||
            storeItem.country_code
          );

        const safePhoneNumber =
          escapeTelegramHtml(
            phoneNumber
          );

        const safeUsername =
          escapeTelegramHtml(
            username
          );

        const formattedCustomerPrice =
          Number(
            customerPrice
          ).toFixed(2);

        if (telegramChatId) {
          const customerTelegramMessage = `
📱 <b>تم حجز رقمك بنجاح</b>

🛍️ <b>الخدمة:</b> ${safeServiceName}
🌍 <b>الدولة:</b> ${safeCountryName}
📞 <b>الرقم:</b> <code>${safePhoneNumber}</code>
💰 <b>السعر:</b> $${formattedCustomerPrice}
⏳ <b>الحالة:</b> بانتظار وصول رمز التفعيل
🧾 <b>رقم الطلب:</b> #${localOrderId}

سيصلك إشعار جديد فور وصول رمز SMS.
          `.trim();

          await sendTelegramMessage(
            telegramChatId,

            customerTelegramMessage,

            process.env
              .TELEGRAM_BOT_TOKEN,

            {
              parseMode: 'HTML',
              timeoutMs: 15000
            }
          );
        }

        const adminChatId =
          process.env
            .ADMIN_TELEGRAM_CHAT_ID ||
          '2096387191';

        if (adminChatId) {
          const adminTelegramMessage = `
🆕 <b>طلب رقم افتراضي جديد</b>

👤 <b>الزبون:</b> ${safeUsername}
🛍️ <b>الخدمة:</b> ${safeServiceName}
🌍 <b>الدولة:</b> ${safeCountryName}
📞 <b>الرقم:</b> <code>${safePhoneNumber}</code>
💵 <b>سعر البيع:</b> $${formattedCustomerPrice}
🏷️ <b>تكلفة المزود:</b> $${Number(
            providerPrice || 0
          ).toFixed(4)}
📡 <b>Operator:</b> ${escapeTelegramHtml(
            selectedOffer
              ?.operator_code ||
            'Unknown'
          )}
🧾 <b>Order ID:</b> #${localOrderId}
🔗 <b>Provider Order:</b> ${escapeTelegramHtml(
            providerOrderId
          )}
📌 <b>الحالة:</b> Waiting for SMS
          `.trim();

          await sendTelegramMessage(
            adminChatId,

            adminTelegramMessage,

            process.env
              .TELEGRAM_BOT_TOKEN,

            {
              parseMode: 'HTML',
              timeoutMs: 15000
            }
          );
        }

      } catch (telegramError) {
        console.error(
          '⚠️ 5SIM Telegram notification failed:',

          telegramError?.message ||
          telegramError
        );
      }

      return res.redirect('/my-orders');

        } catch (error) {
      if (conn) {
        try {
          await conn.rollback();
        } catch (_) {
          // ignore rollback error
        }
      }

      /*
       * إذا الرقم انحجز عند المزود
       * لكن فشل الخصم أو التسجيل المحلي،
       * نلغيه فورًا حتى ما يبقى Order يتيم.
       */
      if (providerPurchase?.id) {
        try {
          await cancelFiveSimOrder(
            providerPurchase.id
          );

          console.log(
            `✅ Canceled orphan 5SIM order ${providerPurchase.id}`
          );

        } catch (cancelError) {
          console.error(
            '❌ Failed to cancel orphan 5SIM order:',
            {
              providerOrderId:
                providerPurchase.id,

              message:
                cancelError?.providerPayload ||
                cancelError?.message ||
                cancelError
            }
          );
        }
      }

      console.error(
        '❌ POST /virtual-numbers/buy/:id:',
        {
          message:
            error.message,

          code:
            error.code,

          status:
            error.httpStatus,

          payload:
            error.providerPayload
        }
      );

      if (
        error.code ===
        'FIVESIM_BALANCE'
      ) {
        return res.redirect(
          `/virtual-numbers/checkout/${storeItemId}?error=balance`
        );
      }

      return res.redirect(
        `/virtual-numbers/checkout/${storeItemId}?error=server`
      );

    } finally {
      if (conn) {
        try {
          conn.release();
        } catch (_) {
          // ignore release error
        }
      }
    }
  }
);

// =============================================
// 5SIM — Customer services list
// =============================================

app.get('/virtual-numbers', async (req, res) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0'
  });

  try {
    const [rows] = await promisePool.query(`
      SELECT
        fs.id,
        fs.product_code,

        COALESCE(
          NULLIF(TRIM(fs.custom_name), ''),
          NULLIF(TRIM(fs.provider_name), ''),
          fs.product_code
        ) AS name,

        COUNT(
          DISTINCT fsi.country_id
        ) AS countries_count,

        MIN(
          fsi.sell_price
        ) AS starting_price,

        (
          SELECT fsi2.store_image

          FROM fivesim_store_items fsi2

          WHERE fsi2.service_id = fs.id
            AND fsi2.is_active = 1
            AND fsi2.sell_price > 0
            AND fsi2.store_image IS NOT NULL
            AND TRIM(fsi2.store_image) <> ''

          ORDER BY
            COALESCE(fsi2.is_featured, 0) DESC,
            COALESCE(fsi2.sort_order, 0) ASC,
            fsi2.id ASC

          LIMIT 1
        ) AS card_image,

        MAX(
          COALESCE(fsi.is_featured, 0)
        ) AS is_featured,

        MIN(
          COALESCE(fsi.sort_order, 0)
        ) AS service_sort_order

      FROM fivesim_store_items fsi

      INNER JOIN fivesim_services fs
        ON fs.id = fsi.service_id

      WHERE fsi.is_active = 1
        AND fsi.sell_price > 0

        AND EXISTS (
          SELECT 1

          FROM fivesim_prices fp

          WHERE fp.country_id = fsi.country_id
            AND fp.service_id = fsi.service_id
            AND fp.available_count > 0
            AND COALESCE(fp.is_out_of_stock, 0) = 0
            AND fp.provider_price > 0
        )

      GROUP BY
        fs.id,
        fs.product_code,
        fs.custom_name,
        fs.provider_name

      ORDER BY
        is_featured DESC,
        service_sort_order ASC,
        name ASC
    `);

    const services = rows.map(row => ({
      id: Number(row.id),

      product_code: String(
        row.product_code || ''
      ).trim(),

      name: String(
        row.name ||
        row.product_code ||
        'Virtual Number'
      ).trim(),

      countries_count: Math.max(
        0,
        Number(row.countries_count || 0)
      ),

      starting_price: Math.max(
        0,
        Number(row.starting_price || 0)
      ),

      card_image: row.card_image
        ? String(row.card_image).trim()
        : null,

      is_featured:
        Number(row.is_featured || 0) === 1,

      sort_order: Number(
        row.service_sort_order || 0
      )
    }));

    return res.render('virtual-numbers-services', {
      user: req.session.user || null,
      services
    });

  } catch (error) {
    console.error(
      '❌ GET /virtual-numbers:',
      {
        code: error.code,
        sqlState: error.sqlState,
        message: error.message || error
      }
    );

    return res.status(500).send(
      'Failed to load virtual number services.'
    );
  }
});

app.get('/virtual-numbers/:serviceCode', async (req, res) => {
  const serviceCode = String(
    req.params.serviceCode || ''
  ).trim().toLowerCase();

  if (!serviceCode) {
    return res.status(400).send('Invalid service.');
  }

  try {
    const [[service]] = await promisePool.query(
      `
      SELECT
        id,
        product_code,

        COALESCE(
          custom_name,
          provider_name,
          product_code
        ) AS name,

        image

      FROM fivesim_services

      WHERE product_code = ?

      LIMIT 1
      `,
      [serviceCode]
    );

    if (!service) {
      return res.status(404).send(
        'Service not found.'
      );
    }

    const [countries] = await promisePool.query(
      `
      SELECT
        fsi.id AS store_item_id,
        fsi.sell_price,
        fsi.is_featured,
        fsi.sort_order,

        fc.code,
        fc.iso,
        fc.prefix,
        fc.image,

        COALESCE(
          fc.custom_name,
          fc.code
        ) AS name,

        SUM(
          CASE
            WHEN fp.available_count > 0
             AND fp.is_out_of_stock = 0
             AND fp.provider_price > 0
            THEN fp.available_count
            ELSE 0
          END
        ) AS available_count

      FROM fivesim_store_items fsi

      JOIN fivesim_countries fc
        ON fc.id = fsi.country_id

      JOIN fivesim_services fs
        ON fs.id = fsi.service_id

      LEFT JOIN fivesim_prices fp
        ON fp.country_id = fsi.country_id
       AND fp.service_id = fsi.service_id

      WHERE fs.product_code = ?
        AND fsi.is_active = 1
        AND fsi.sell_price > 0

      GROUP BY
        fsi.id,
        fsi.sell_price,
        fsi.is_featured,
        fsi.sort_order,
        fc.code,
        fc.iso,
        fc.prefix,
        fc.image,
        fc.custom_name

      HAVING available_count > 0

      ORDER BY
        fsi.is_featured DESC,
        fsi.sort_order ASC,
        name ASC
      `,
      [serviceCode]
    );

    return res.render('virtual-numbers-countries', {
      user: req.session.user || null,
      service,
      countries
    });
  } catch (error) {
    console.error(
      '❌ GET /virtual-numbers/:serviceCode:',
      error
    );

    return res.status(500).send(
      'Failed to load available countries.'
    );
  }
});


app.post('/telegram/link', (req, res) => {
  const userId = req.session?.user?.id;
  const code = String(req.body?.code || '').trim();

  if (!userId) return res.status(401).send("❌ Please login first.");
  if (!/^\d{6}$/.test(code)) return res.status(400).send("❌ Invalid code.");

  db.query(
    "SELECT chat_id, expires_at FROM telegram_link_codes WHERE code=? LIMIT 1",
    [code],
    (err, rows) => {
      if (err) return res.status(500).send("❌ Database error.");
      if (!rows || rows.length === 0) return res.status(400).send("❌ Code not found.");

      const { chat_id, expires_at } = rows[0];
      if (Date.now() > new Date(expires_at).getTime()) {
        return res.status(400).send("❌ Code expired. Go back to the bot and /start again.");
      }

      db.query(
        "UPDATE users SET telegram_chat_id=? WHERE id=?",
        [chat_id, userId],
        (err2) => {
          if (err2) return res.status(500).send("❌ Failed to link Telegram.");

          db.query("DELETE FROM telegram_link_codes WHERE code=?", [code], () => {});
          return res.send("✅ Telegram linked successfully!");
        }
      );
    }
  );
});

app.post(
  '/add-balance/whish/usd',
  checkWhishUploadAuth,
  secureWhishUpload,
  verifyWhishImage,
  (req, res) => {
  const { amount } = req.body;
  const userId = req.session.user.id;
  const currency = 'USD';
  const proofImage = req.file?.filename;

  // إشعار داخلي في قاعدة البيانات
  const insertNotificationSql = `
    INSERT INTO notifications (user_id, message, type, created_at)
    VALUES (?, ?, 'balance_request', NOW())
  `;
  const notificationMsg = `طلب تعبئة رصيد جديد بقيمة ${amount} ${currency}`;

  db.query(insertNotificationSql, [userId, notificationMsg], (notifErr) => {
    if (notifErr) {
      console.error('Error saving notification:', notifErr);
      return res.status(500).send('Internal server error.');
    }

    // حفظ طلب التعبئة في قاعدة البيانات
    const insertBalanceSql = `
      INSERT INTO balance_requests (user_id, amount, currency, proof_image, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', NOW())
    `;

    db.query(insertBalanceSql, [userId, amount, currency, proofImage], async (balanceErr) => {
      if (balanceErr) {
        console.error('Error saving USD balance request:', balanceErr);
        return res.status(500).send('Internal server error.');
      }

      // إرسال إشعار عبر تلغرام للأدمن (via RELAY)
      try {
        const adminChatId = process.env.ADMIN_TELEGRAM_CHAT_ID || '2096387191';
        const username = req.session.user?.username || userId;

        let msg =
          `📥 *New Balance Top-up Request*\n\n` +
          `👤 User: ${username}\n` +
          `💰 Amount: ${amount} ${currency}`;

        if (proofImage) {
          const imageUrl = `https://akcell.store/uploads/whish/${proofImage}`;
          msg += `\n🖼 [Proof Image](${imageUrl})`;
        }

        // ✅ Relay sender (no direct api.telegram.org)
        await sendTelegramMessage(
          adminChatId,
          msg,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'Markdown', timeoutMs: 15000 }
        );
      } catch (err) {
        console.error('Error sending Telegram message (via relay):', err?.message || err);
        // لا توقف العملية لو فشل التلغرام
      }

      // بعد كل شيء تمام، رجع المستخدم لصفحة الشكر
      return res.redirect('/thank-you');
    });
  });
});


app.get('/thank-you', (req, res) => {
  res.render('thank-you'); // إذا اسم الملف thank-you.ejs
});


// ربط chatId بالمستخدم المسجل حالياً
app.get('/set-telegram/:chatId', (req, res) => {
  const userId = req.session.user?.id;
  const chatId = req.params.chatId;

  if (!userId) {
    return res.redirect('/login?error=not_logged_in');
  }

  db.query(
    'UPDATE users SET telegram_chat_id = ? WHERE id = ?',
    [chatId, userId],
    (err) => {
      if (err) {
        console.error("❌ Error saving chat ID:", err.message);
        return res.status(500).send('❌ حدث خطأ أثناء ربط الحساب، حاول لاحقاً.');
      }

      return res.send('✅ تم ربط حسابك بنجاح مع البوت! ستصلك الإشعارات الآن على تيليغرام.');
    }
  );
});




app.post(
  '/add-balance/whish/lbp',
  checkWhishUploadAuth,
  secureWhishUpload,
  verifyWhishImage,
  (req, res) => {
  const { amount } = req.body;
  const userId = req.session.user.id;
  const currency = 'LBP';
  const proofImage = req.file?.filename; // ✅ ما يكسر إذا ما في ملف

  // إشعار داخلي
  const insertNotificationSql = `
    INSERT INTO notifications (user_id, message, type, created_at)
    VALUES (?, ?, 'balance_request', NOW())
  `;
  const notificationMsg = `طلب تعبئة رصيد جديد بقيمة ${amount} ${currency}`;

  db.query(insertNotificationSql, [userId, notificationMsg], (notifErr) => {
    if (notifErr) {
      console.error('Error saving notification:', notifErr);
      return res.status(500).send('Internal server error.');
    }

    // إدخال الطلب
    const insertBalanceSql = `
      INSERT INTO balance_requests (user_id, amount, currency, proof_image, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', NOW())
    `;

    db.query(insertBalanceSql, [userId, amount, currency, proofImage], async (balanceErr) => {
      if (balanceErr) {
        console.error('Error saving LBP balance request:', balanceErr);
        return res.status(500).send('Internal server error.');
      }

      // إشعار تلغرام للأدمن (via RELAY)
      try {
        const adminChatId = process.env.ADMIN_TELEGRAM_CHAT_ID || '2096387191';
        const username = req.session.user?.username || userId;

        let msg =
          `📥 *New Balance Top-up Request*\n\n` +
          `👤 User: ${username}\n` +
          `💰 Amount: ${amount} ${currency}`;

        if (proofImage) {
          const imageUrl = `https://akcell.store/uploads/whish/${proofImage}`;
          msg += `\n🖼 [Proof Image](${imageUrl})`;
        }

        await sendTelegramMessage(
          adminChatId,
          msg,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'Markdown', timeoutMs: 15000 }
        );
      } catch (err) {
        console.error('Error sending Telegram message (LBP via relay):', err?.message || err);
        // لا نوقف العملية
      }

      // تحويل المستخدم لصفحة الشكر
      return res.redirect('/thank-you');
    });
  });
});


app.get('/add-balance/whish', (req, res) => {
  res.render('add-balance-menu'); // بتكون صفحة وسيطة فيها اختيار USD أو LBP
});

// صفحة تعبئة الدولار
app.get('/add-balance/whish/usd', (req, res) => {
  res.render('add-balance/whish-usd'); // لازم يكون في ملف add-balance-whish-usd.ejs
});

// صفحة تعبئة الليرة
app.get('/add-balance/whish/lbp', (req, res) => {
  res.render('add-balance/whish-lbp');
 // لازم يكون في ملف add-balance-whish-lbp.ejs
});



app.post("/telegram/webhook", express.json(), (req, res) => {
  console.log("📩 TG update received:", req.body?.message?.text || req.body?.callback_query?.data);
  try {
    bot.processUpdate(req.body);
    res.sendStatus(200);
  } catch (e) {
    console.error("❌ webhook error:", e.message);
    res.sendStatus(500);
  }
});




// --- صفحات الفئات الرئيسية (ثابتة) ---


// Terms & Policies - Public Page
app.get('/terms-and-policies', (req, res) => {
  res.render('terms-and-policies', {
    user: req.session.user || null,
    policyUpdatedAt: 'December 27, 2026'
  });
});


app.get('/login', (req, res) => {
  res.render('login', { query: req.query });
});


app.get('/accounts', async (req, res) => {
  try {
    const [dynamicSubcategories] = await promisePool.query(`
      SELECT id, name, slug, main_category, image, sort_order
      FROM sql_subcategories
      WHERE main_category = ?
        AND active = 1
      ORDER BY sort_order ASC, id ASC
    `, ['Accounts']);

    res.render('accounts', {
      user: req.session.user || null,
      dynamicSubcategories
    });

  } catch (err) {
    console.error('❌ Error loading Accounts sub-categories:', err);

    res.render('accounts', {
      user: req.session.user || null,
      dynamicSubcategories: []
    });
  }
});

app.get('/ai-section', async (req, res) => {
  try {
    const [dynamicSubcategories] = await promisePool.query(`
      SELECT id, name, slug, main_category, image, sort_order
      FROM sql_subcategories
      WHERE main_category = ?
        AND active = 1
      ORDER BY sort_order ASC, id ASC
    `, ['AI Tools']);

    res.render('ai-section', {
      user: req.session.user || null,
      dynamicSubcategories
    });

  } catch (err) {
    console.error('❌ Error loading AI Tools sub-categories:', err);

    
    res.render('ai-section', {
      user: req.session.user || null,
      dynamicSubcategories: []
    });
  }
});

app.get('/category/:slug', async (req, res) => {
  try {
    const slug = (req.params.slug || '').trim();

    // Get the dynamic sub-category
    const [categoryRows] = await promisePool.query(
      `
        SELECT *
        FROM sql_subcategories
        WHERE slug = ?
          AND active = 1
        LIMIT 1
      `,
      [slug]
    );

    if (!categoryRows.length) {
      return res.status(404).send('Category not found');
    }

    const category = categoryRows[0];

    // Get local SQL products belonging to it
    const [products] = await promisePool.query(
      `
        SELECT *
        FROM products
        WHERE main_category = ?
          AND sub_category = ?
          AND active = 1
        ORDER BY sort_order ASC, id ASC
      `,
      [
        category.main_category,
        category.name
      ]
    );

    const user = req.session.user || null;

    const finalProducts =
      applyDealerPricingToProducts(products, user);

    res.render('sql-subcategory', {
      user,
      category,
      products: finalProducts
    });

  } catch (err) {
    console.error('❌ Dynamic SQL category error:', err);
    return res.status(500).send('Server error');
  }
});


app.post('/admin/sql-subcategories/:id/edit', checkAdmin, async (req, res) => {
  const connection = await promisePool.getConnection();

  try {
    const categoryId = parseInt(req.params.id, 10);

    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      connection.release();
      return res.status(400).send('Invalid sub-category ID');
    }

    const {
      name,
      main_category,
      image,
      sort_order
    } = req.body;

    if (!name || !main_category) {
      connection.release();
      return res.status(400).send('Name and Main Category are required');
    }

    const cleanName = name.trim();
    const cleanMainCategory = main_category.trim();

    const slug = cleanName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!slug) {
      connection.release();
      return res.status(400).send('Invalid sub-category name');
    }

    const cleanImage =
      image && image.trim()
        ? image.trim()
        : null;

    const cleanSortOrder =
      Number.isFinite(Number(sort_order))
        ? Number(sort_order)
        : 0;

    const active =
      req.body.active === '1' ||
      req.body.active === 'on'
        ? 1
        : 0;

    await connection.beginTransaction();

    // Get old category data
    const [rows] = await connection.query(
      `
        SELECT *
        FROM sql_subcategories
        WHERE id = ?
        LIMIT 1
        FOR UPDATE
      `,
      [categoryId]
    );

    if (!rows.length) {
      await connection.rollback();
      connection.release();
      return res.status(404).send('Sub-category not found');
    }

    const oldCategory = rows[0];

    // Update category
    await connection.query(
      `
        UPDATE sql_subcategories
        SET
          name = ?,
          slug = ?,
          main_category = ?,
          image = ?,
          sort_order = ?,
          active = ?
        WHERE id = ?
      `,
      [
        cleanName,
        slug,
        cleanMainCategory,
        cleanImage,
        cleanSortOrder,
        active,
        categoryId
      ]
    );

    // Keep existing products linked if name/main category changed
    if (
      oldCategory.name !== cleanName ||
      oldCategory.main_category !== cleanMainCategory
    ) {
      await connection.query(
        `
          UPDATE products
          SET
            main_category = ?,
            sub_category = ?
          WHERE main_category = ?
            AND sub_category = ?
        `,
        [
          cleanMainCategory,
          cleanName,
          oldCategory.main_category,
          oldCategory.name
        ]
      );
    }

    await connection.commit();
    connection.release();

    return res.redirect('/admin/sql-subcategories');

  } catch (err) {
    try {
      await connection.rollback();
    } catch (_) {}

    connection.release();

    if (err?.code === 'ER_DUP_ENTRY') {
      return res
        .status(400)
        .send('A sub-category with this slug already exists');
    }

    console.error('❌ Error editing SQL sub-category:', err);
    return res.status(500).send('Server error');
  }
});


// =========================================================
// SQL SUB-CATEGORIES - TOGGLE ACTIVE
// =========================================================
app.post('/admin/sql-subcategories/:id/toggle', checkAdmin, async (req, res) => {
  try {
    const categoryId = parseInt(req.params.id, 10);

    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      return res.status(400).send('Invalid sub-category ID');
    }

    const [result] = await promisePool.query(
      `
        UPDATE sql_subcategories
        SET active = IF(active = 1, 0, 1)
        WHERE id = ?
      `,
      [categoryId]
    );

    if (!result.affectedRows) {
      return res.status(404).send('Sub-category not found');
    }

    return res.redirect('/admin/sql-subcategories');

  } catch (err) {
    console.error('❌ Error toggling SQL sub-category:', err);
    return res.status(500).send('Server error');
  }
});


// =========================================================
// SQL SUB-CATEGORIES - DELETE
// =========================================================
app.post('/admin/sql-subcategories/:id/delete', checkAdmin, async (req, res) => {
  try {
    const categoryId = parseInt(req.params.id, 10);

    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      return res.status(400).send('Invalid sub-category ID');
    }

    // Delete ONLY the sub-category metadata.
    // Products are intentionally NOT deleted.
    const [result] = await promisePool.query(
      `
        DELETE FROM sql_subcategories
        WHERE id = ?
      `,
      [categoryId]
    );

    if (!result.affectedRows) {
      return res.status(404).send('Sub-category not found');
    }

    return res.redirect('/admin/sql-subcategories');

  } catch (err) {
    console.error('❌ Error deleting SQL sub-category:', err);
    return res.status(500).send('Server error');
  }
});



// ====== Games: list categories ======
app.get('/games', async (req, res) => {
  const q = (sql, p = []) =>
    new Promise((ok, no) => db.query(sql, p, (e, r) => (e ? no(e) : ok(r))));

  try {
    const rows = await q(`
      SELECT
        c.id,
        c.label,
        c.slug,
        c.image AS image_url,
        c.sort_order,
        c.active,

        (
          SELECT COUNT(*)
          FROM selected_api_products sap
          WHERE sap.category COLLATE utf8mb4_general_ci = c.slug COLLATE utf8mb4_general_ci
            AND sap.active = 1
        )
        +
        (
          SELECT COUNT(*)
          FROM products p
          WHERE p.active = 1
            AND LOWER(p.main_category) COLLATE utf8mb4_general_ci IN ('games', 'game')
            AND (
              LOWER(p.sub_category) COLLATE utf8mb4_general_ci = LOWER(c.slug) COLLATE utf8mb4_general_ci
              OR LOWER(p.sub_category) COLLATE utf8mb4_general_ci = LOWER(c.label) COLLATE utf8mb4_general_ci
            )
        ) AS products_count

      FROM api_categories c
      WHERE c.active = 1
        AND c.section COLLATE utf8mb4_general_ci = 'games'
      ORDER BY c.sort_order ASC, c.label ASC
    `);

    res.render('games', {
      user: req.session.user || null,
      categories: rows.map(c => ({
        ...c,
        image_url: c.image_url || '/images/default-category.png',
      })),
    });
  } catch (err) {
    console.error('Load /games error:', err);
    res.status(500).send('Failed to load games categories');
  }
});
// ====== Games: products in a single category ======
app.get('/games/:slug', async (req, res) => {
  const { slug } = req.params;
  const q = (sql, p = []) =>
    new Promise((ok, no) => db.query(sql, p, (e, r) => (e ? no(e) : ok(r))));

  try {
    const [category] = await q(`
      SELECT id, label, slug, image AS image_url
      FROM api_categories
      WHERE slug = ? AND active = 1 AND section = 'games'
      LIMIT 1
    `, [slug]);

    if (!category) return res.status(404).send('Category not found');

    // API products
    const selected = await q(
      `SELECT * FROM selected_api_products WHERE active = 1 AND category = ?`,
      [slug]
    );

    const map = new Map(selected.map(p => [Number(p.product_id), p]));

    const apiProductsRaw = await getCachedAPIProducts();

    const apiProducts = apiProductsRaw
      .filter(p => map.has(Number(p.id)))
      .map(p => {
        const c = map.get(Number(p.id));
        const isQty = Number(c.variable_quantity) === 1;

        return {
          id: p.id,
          source: 'api',
          checkout_url: `/api-checkout/${p.id}`,
          name: c.custom_name || p.name,
          image: c.custom_image || p.image || '/images/default-product.png',
          price: isQty ? null : Number(c.custom_price || p.price),
          variable_quantity: isQty ? 1 : 0,
          unit_label: c.unit_label || 'units',
          requires_player_id: (c.player_check ?? p.player_check) ? 1 : 0,
          is_out_of_stock: Number(c.is_out_of_stock) === 1 ? 1 : 0,
        };
      });

    // SQL products
    const sqlRows = await q(`
  SELECT *
  FROM products
  WHERE active = 1
    AND LOWER(main_category) COLLATE utf8mb4_general_ci IN ('games', 'game')
    AND (
      LOWER(sub_category) COLLATE utf8mb4_general_ci = LOWER(?) COLLATE utf8mb4_general_ci
      OR LOWER(sub_category) COLLATE utf8mb4_general_ci = LOWER(?) COLLATE utf8mb4_general_ci
    )
  ORDER BY sort_order ASC, id ASC
`, [category.slug, category.label]);

    const sqlProducts = applyUserDiscountToProducts(sqlRows, req.session.user || null)
      .map(p => ({
        id: p.id,
        source: 'sql',
        checkout_url: `/checkout/${p.id}`,
        name: p.name,
        image: p.image || '/images/default-product.png',
        price: Number(p.price || 0),
        variable_quantity: 0,
        unit_label: null,
        requires_player_id: Number(p.requires_player_id || 0),
        is_out_of_stock: Number(p.is_out_of_stock || 0),
      }));

    const products = [...apiProducts, ...sqlProducts];

    res.render('api-category-list', {
      user: req.session.user || null,
      category: {
        ...category,
        image_url: category.image_url || '/images/default-category.png',
      },
      products,
    });
  } catch (err) {
    console.error('Load /games/:slug error:', err);
    res.status(500).send('Failed to load category products');
  }
});


  const q = (sql, params = []) => new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });


app.get('/communication', async (req, res) => {
  try {
    const [dynamicSubcategories] = await promisePool.query(`
      SELECT id, name, slug, main_category, image, sort_order
      FROM sql_subcategories
      WHERE main_category = ?
        AND active = 1
      ORDER BY sort_order ASC, id ASC
    `, ['Communication']);

    res.render('communication', {
      user: req.session.user || null,
      dynamicSubcategories
    });

  } catch (err) {
    console.error('❌ Error loading Communication sub-categories:', err);

    res.render('communication', {
      user: req.session.user || null,
      dynamicSubcategories: []
    });
  }
});
app.get('/giftcards', async (req, res) => {
  try {
    const [dynamicSubcategories] = await promisePool.query(`
      SELECT id, name, slug, main_category, image, sort_order
      FROM sql_subcategories
      WHERE main_category = ?
        AND active = 1
      ORDER BY sort_order ASC, id ASC
    `, ['Gift Cards']);

    res.render('giftcards', {
      user: req.session.user || null,
      dynamicSubcategories
    });

  } catch (err) {
    console.error('❌ Error loading Gift Cards sub-categories:', err);

    res.render('giftcards', {
      user: req.session.user || null,
      dynamicSubcategories: []
    });
  }
});


// قائمة الأقسام (تظهر للزائر)
// صفحة اختيار الخدمة (Accounts / Apps)
app.get('/apps-section', async (req, res) => {
  const q = (sql, p = []) => new Promise((ok, no) => db.query(sql, p, (e, r) => e ? no(e) : ok(r)));
  try {
    const categories = await q(`
      SELECT
        c.id,
        c.label,
        c.slug,
        c.image AS image_url,
        c.sort_order,
        c.active,
        COUNT(sap.product_id) AS products_count
      FROM api_categories c
      LEFT JOIN selected_api_products sap
        ON sap.category = c.slug AND sap.active = 1
      WHERE c.active = 1 AND c.section = 'apps'
      GROUP BY c.id, c.label, c.slug, c.image, c.sort_order, c.active
      ORDER BY c.sort_order ASC, c.label ASC
    `);

    res.render('apps-section', {
      user: req.session.user || null,
      categories: categories.map(c => ({
        ...c,
        image_url: c.image_url || '/images/default-category.png'
      }))
    });
  } catch (err) {
    console.error('Load /apps-section error:', err);
    res.status(500).send('Failed to load apps categories');
  }
});





app.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error("Error destroying session:", err);
      return res.status(500).send("Could not log out.");
    }
    res.redirect('/'); // أو أي صفحة تسجيل دخول عندك
  });
});

app.get('/processing', checkAuth, (req, res) => {
  res.render('order-processing'); // تأكد أن الملف اسمه order-processing.ejs وموجود بـ views/
});


// --- صفحات المنتجات (ديناميكية) ---
app.get('/netflixH-section', (req, res) => {
  const user = req.session.user || null;

  const sql = `
    SELECT *
    FROM products
    WHERE sub_category = 'Netflix High Quality'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error('❌ Netflix HQ fetch error:', err.message || err);
      return res.status(500).send('Server error');
    }

    // ⛔ ما نغير منطق الخصم
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('netflixH-section', {
      user,
      products: finalProducts
    });
  });
});


app.get('/windows-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Windows key'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (windows-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('windows-section', { user, products: finalProducts });
  });
});

app.get('/office-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Microsoft office keys'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (office-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('office-section', { user, products: finalProducts });
  });
});

app.get('/roblox', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Roblox Cards'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (roblox):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('roblox', { user, products: finalProducts });
  });
});

app.get('/itunes', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'iTunes Cards'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (itunes):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('itunes', { user, products: finalProducts });
  });
});

app.get('/playstation', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'PlayStation Cards'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (playstation):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('playstation', { user, products: finalProducts });
  });
});

app.get('/xbox', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Xbox Cards'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (xbox):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('xbox', { user, products: finalProducts });
  });
});

app.get('/cyberghost', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Cyber Ghost'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (cyberghost):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('cyberghost', { user, products: finalProducts });
  });
});

app.get('/telegramstars', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Telegram Stars'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (telegramstars):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('telegramstars', { user, products: finalProducts });
  });
});

app.get('/spotifyN-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Spotify Normal Quality'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (spotifyN-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('spotifyN-section', { user, products: finalProducts });
  });
});

app.get('/spotifyH-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Spotify High Quality'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (spotifyH-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('spotifyH-section', { user, products: finalProducts });
  });
});

app.get('/netflixL-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Netflix Normal Quality'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (netflixL-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('netflixL-section', { user, products: finalProducts });
  });
});

app.get('/iptv-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'IPTV'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (iptv-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('iptv-section', { user, products: finalProducts });
  });
});

app.get('/ibo', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'IBO player'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (ibo):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('ibo', { user, products: finalProducts });
  });
});


app.get('/openart', (req, res) => {
  const sql = `
    SELECT *
    FROM products
    WHERE main_category = 'AI Tools'
      AND sub_category = 'OpenArt AI'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (openart):", err.message || err);
      return res.status(500).send("Server error");
    }

    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('openart', { user, products: finalProducts });
  });
});

app.get('/office365', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Microsoft Office 365'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (office365):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('office365', { user, products: finalProducts });
  });
});



app.get('/hailuo', (req, res) => {
  const sql = `
    SELECT *
    FROM products
    WHERE main_category = 'AI Tools'
      AND sub_category = 'Hailuo AI'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (hailuo):", err.message || err);
      return res.status(500).send("Server error");
    }

    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('hailuo', { user, products: finalProducts });
  });
});

app.get('/lovable', (req, res) => {
  const sql = `
    SELECT *
    FROM products
    WHERE main_category = 'AI Tools'
      AND sub_category = 'Lovable AI'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (lovable):", err.message || err);
      return res.status(500).send("Server error");
    }

    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('lovable', { user, products: finalProducts });
  });
});

app.get('/gamma', (req, res) => {
  const sql = `
    SELECT *
    FROM products
    WHERE main_category = 'AI Tools'
      AND sub_category = 'Gamma AI'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (gamma):", err.message || err);
      return res.status(500).send("Server error");
    }

    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('gamma', { user, products: finalProducts });
  });
});

app.get('/duolingo', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE sub_category = 'Duolingo'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (duolingo):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('duolingo', { user, products: finalProducts });
  });
});

app.get('/touch-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Touch'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (touch-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('touch-section', { user, products: finalProducts });
  });
});

app.get('/alfa-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Alfa'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (alfa-section):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('alfa-section', { user, products: finalProducts });
  });
});

app.get('/akdrama', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'AK DRAMA'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (akdrama):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('akdrama', { user, products: finalProducts });
  });
});

app.get('/u-share', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Alfa U-share'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Database error (u-share):", err.message || err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('u-share', { user, products: finalProducts });
  });
});



app.get('/my-orders', checkAuth, (req, res) => {
  const userId = Number(req.session.user?.id);

  const from = String(req.query.from || '').trim();
  const to = String(req.query.to || '').trim();
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'all').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.redirect('/login');
  }

  const params = [userId];
  let where = 'WHERE o.userId = ?';

  // =====================================
  // Date filters
  // =====================================

  if (from) {
    where += ' AND o.purchaseDate >= ?';
    params.push(`${from} 00:00:00`);
  }

  if (to) {
    where += ' AND o.purchaseDate <= ?';
    params.push(`${to} 23:59:59`);
  }

  // =====================================
  // Search by local order ID or product
  // =====================================

  if (q) {
    const numericOrderId = Number(q);

    if (
      Number.isInteger(numericOrderId) &&
      numericOrderId > 0
    ) {
      where += ' AND (o.id = ? OR o.productName LIKE ?)';
      params.push(numericOrderId, `%${q}%`);
    } else {
      where += ' AND o.productName LIKE ?';
      params.push(`%${q}%`);
    }
  }

  const sql = `
    SELECT
      o.id,
      o.userId,
      o.productName,
      o.price,
      o.purchaseDate,
      o.status,
      o.order_details,
      o.admin_reply,
      o.product_id,
      o.is_new,
      o.provider,
      o.provider_order_id,
      o.source,
      o.fulfillment_mode,
      o.stock_fallback,

      /* =================================
         SMM fields — SMM orders only
         ================================= */
      so.provider_status AS smm_provider_status,
      so.delivered_qty AS smm_delivered_qty,
      so.remains_qty AS smm_remains_qty,
      so.quantity AS smm_quantity,

      /* =================================
         5SIM fields — 5SIM orders only
         ================================= */
      fvo.id AS fivesim_local_id,
      fvo.provider_order_id AS fivesim_provider_order_id,
      fvo.phone_number AS fivesim_phone_number,
      fvo.sms_code AS fivesim_sms_code,
      fvo.sms_text AS fivesim_sms_text,
      fvo.country_code AS fivesim_country_code,
      fvo.service_code AS fivesim_service_code,
      fvo.status AS fivesim_status,
      fvo.provider_status AS fivesim_provider_status,
      fvo.expires_at AS fivesim_expires_at,
      fvo.refunded AS fivesim_refunded,
      fvo.refund_amount AS fivesim_refund_amount

    FROM orders o

    LEFT JOIN smm_orders so
      ON o.provider = 'smm'
     AND so.provider_order_id = o.provider_order_id

    LEFT JOIN fivesim_orders fvo
      ON o.provider = 'fivesim'
     AND fvo.order_id = o.id

    ${where}

    ORDER BY o.id DESC
    LIMIT 300
  `;

  db.query(sql, params, (err, rows) => {
    if (err) {
      console.error('❌ GET /my-orders error:', {
        message: err.message,
        code: err.code
      });

      return res.status(500).send('Server error');
    }

    const allOrders = (rows || []).map((row) => {
      let displayStatus = row.status || 'Waiting';

      // =====================================
      // SMM status mapping
      // =====================================

      if (row.provider === 'smm') {
        const providerStatus = String(
          row.smm_provider_status || ''
        )
          .trim()
          .toLowerCase();

        if (
          providerStatus === 'completed' ||
          providerStatus === 'completedpartial'
        ) {
          displayStatus = 'Accepted';

        } else if (providerStatus === 'partial') {
          displayStatus = 'Partial';

        } else if (
          providerStatus === 'canceled' ||
          providerStatus === 'cancelled' ||
          providerStatus === 'refunded'
        ) {
          displayStatus = 'Rejected';

        } else if (
          providerStatus === 'processing' ||
          providerStatus === 'in progress' ||
          providerStatus === 'pending'
        ) {
          displayStatus = 'In progress';
        }
      }

      // =====================================
      // 5SIM status mapping
      // =====================================

      if (row.provider === 'fivesim') {
        const providerStatus = String(
          row.fivesim_provider_status ||
          row.fivesim_status ||
          ''
        )
          .trim()
          .toLowerCase();

        const hasSmsCode = Boolean(
          String(row.fivesim_sms_code || '').trim()
        );

        if (hasSmsCode) {
          displayStatus = 'Accepted';

        } else if (
          providerStatus.includes('canceled') ||
          providerStatus.includes('cancelled') ||
          providerStatus.includes('banned') ||
          providerStatus.includes('timeout') ||
          providerStatus.includes('expired') ||
          providerStatus.includes('refunded')
        ) {
          displayStatus = 'Rejected';

        } else {
          displayStatus = 'In progress';
        }
      }

      /*
       * الطلبات العادية وDailyCard لا نلمس حالتها.
       * تبقى معتمدة على orders.status كما كانت سابقًا.
       */

      return {
        ...row,
        displayStatus,

        // أسماء توافق الـEJS الجديد
        provider_status: row.smm_provider_status,
        delivered_qty: row.smm_delivered_qty,
        remains_qty: row.smm_remains_qty
      };
    });

    // =====================================
    // Status filter after provider mapping
    // =====================================

    const allowedStatuses = new Set([
      'all',
      'Waiting',
      'In progress',
      'Accepted',
      'Partial',
      'Rejected'
    ]);

    const safeStatus = allowedStatuses.has(status)
      ? status
      : 'all';

    const filteredOrders =
      safeStatus === 'all'
        ? allOrders
        : allOrders.filter((order) => {
            return String(
              order.displayStatus || 'Waiting'
            ) === safeStatus;
          });

    const total = filteredOrders.reduce(
      (sum, order) => {
        return sum + (Number(order.price) || 0);
      },
      0
    );

    return res.render('my-orders', {
      user: req.session.user,
      orders: filteredOrders,
      total,
      filters: {
        from,
        to,
        q,
        status: safeStatus
      }
    });
  });
});


app.get('/checkout/:id', checkAuth, (req, res) => {
  const productId = parseInt(req.params.id, 10);
  const error = req.query.error || null;

  if (!Number.isFinite(productId)) {
    return res.status(400).send('❌ Invalid product ID.');
  }

  const user = req.session.user || null;

  const productSql = `
    SELECT *
    FROM products
    WHERE id = ?
    LIMIT 1
  `;

  const optionsSql = `
    SELECT
      id,
      product_id,
      option_label,
      option_value,
      price,
      level_2_price,
      level_3_price,
      level_4_price,
      level_5_price,
      sort_order,
      is_active
    FROM product_checkout_options
    WHERE product_id = ?
      AND is_active = 1
    ORDER BY sort_order ASC, id ASC
  `;

  const stockSql = `
    SELECT 1
    FROM product_stock_items
    WHERE product_id = ?
      AND status = 'available'
    LIMIT 1
  `;

  db.query(productSql, [productId], (err, results) => {
    if (err) {
      console.error(
        '❌ /checkout/:id product error:',
        err.message || err
      );

      return res.status(500).send('Server error.');
    }

    if (!results || results.length === 0) {
      return res.status(404).send('❌ Product not found.');
    }

    const product = results[0];

    product.source = 'sql';

    // =====================================================
    // OUT OF STOCK
    // =====================================================
    if (
      Object.prototype.hasOwnProperty.call(
        product,
        'is_out_of_stock'
      )
    ) {
      const oos =
        Number(product.is_out_of_stock) === 1 ||
        product.is_out_of_stock === true;

      if (oos) {
        return res
          .status(403)
          .send('This product is currently out of stock.');
      }
    }

    // =====================================================
    // ERROR MESSAGES
    // =====================================================
    let errorMessage = '';

    if (error === 'balance') {
      errorMessage = 'Insufficient balance.';
    } else if (error === 'server') {
      errorMessage =
        'Server error during purchase. Please try again.';
    } else if (error === 'invalid_option') {
      errorMessage = 'Invalid option selected.';
    } else if (error === 'missing_option') {
      errorMessage =
        'Please choose an option before buying.';
    }

    // =====================================================
    // NOTES
    // =====================================================
    const notes =
      product.notes &&
      String(product.notes).trim() !== ''
        ? String(product.notes).trim()
        : null;

    // =====================================================
    // IDEMPOTENCY
    // =====================================================
    const idemKey = uuidv4();

    req.session.idemKey = idemKey;

    // =====================================================
    // DELIVERY MODE
    // =====================================================
    const deliveryMode =
      (product.delivery_mode || 'manual')
        .toString()
        .toLowerCase()
        .trim();

    product.delivery_mode = deliveryMode;

    // =====================================================
    // MANUAL DISCOUNT
    // =====================================================
    // IMPORTANT:
    // This is ONLY users.discount_percent.
    // It does NOT include the old automatic level discounts.
    let manualDiscountPercent =
      Number(user?.discount_percent || 0);

    if (!Number.isFinite(manualDiscountPercent)) {
      manualDiscountPercent = 0;
    }

    manualDiscountPercent =
      Math.min(
        Math.max(manualDiscountPercent, 0),
        100
      );

    const applyManualDiscount = (price) => {
      const base = Number(price || 0);

      if (!Number.isFinite(base)) {
        return 0;
      }

      const finalPrice =
        base *
        (1 - manualDiscountPercent / 100);

      return Number(finalPrice.toFixed(2));
    };

    // =====================================================
    // OPTIONS
    // =====================================================
    db.query(
      optionsSql,
      [productId],
      (optErr, optionRows) => {

        if (optErr) {
          console.error(
            '❌ /checkout/:id options error:',
            optErr.message || optErr
          );

          return res
            .status(500)
            .send('Server error.');
        }

        const hasOptions =
          Array.isArray(optionRows) &&
          optionRows.length > 0;

        let checkoutOptions = [];

        // =================================================
        // OPTIONS PRODUCT
        // =================================================
        if (hasOptions) {

          checkoutOptions =
            optionRows.map(opt => {

              // Retail/base price
              const retailPrice =
                Number(opt.price || 0);

              // First apply Dealer Level pricing
              const dealerPrice =
                getLocalOptionPriceForUser(
                  opt,
                  product,
                  user
                );

              // Then manual discount_percent
              const finalPrice =
                applyManualDiscount(
                  dealerPrice
                );

              return {
                ...opt,

                // Retail/base price
                retail_price:
                  Number.isFinite(retailPrice)
                    ? Number(
                        retailPrice.toFixed(2)
                      )
                    : 0,

                // Price after Level pricing,
                // before manual discount
                dealer_price:
                  Number.isFinite(
                    Number(dealerPrice)
                  )
                    ? Number(
                        Number(
                          dealerPrice
                        ).toFixed(2)
                      )
                    : 0,

                // Used by current EJS as crossed price.
                original_price:
                  Number.isFinite(
                    Number(dealerPrice)
                  )
                    ? Number(
                        Number(
                          dealerPrice
                        ).toFixed(2)
                      )
                    : 0,

                // FINAL price
                price: finalPrice
              };
            });

          const firstOption =
            checkoutOptions[0];

          product.original_price =
            Number(
              firstOption.original_price || 0
            );

          product.price =
            Number(
              firstOption.price || 0
            );

          product.retail_price =
            Number(
              firstOption.retail_price || 0
            );

          product.dealer_price =
            Number(
              firstOption.dealer_price || 0
            );

          product.has_checkout_options = true;

        // =================================================
        // FIXED PRODUCT
        // =================================================
        } else {

          const retailPrice =
            Number(product.price || 0);

          // First Dealer Level
          const dealerPrice =
            getLocalProductPriceForUser(
              product,
              user
            );

          // Then manual discount
          const finalPrice =
            applyManualDiscount(
              dealerPrice
            );

          product.retail_price =
            Number.isFinite(retailPrice)
              ? Number(
                  retailPrice.toFixed(2)
                )
              : 0;

          product.dealer_price =
            Number.isFinite(
              Number(dealerPrice)
            )
              ? Number(
                  Number(
                    dealerPrice
                  ).toFixed(2)
                )
              : 0;

          // Current EJS uses this for strikethrough.
          product.original_price =
            product.dealer_price;

          product.price =
            finalPrice;

          product.has_checkout_options =
            false;
        }

        product.manual_discount_percent =
          manualDiscountPercent;

        product.user_level =
          normalizeUserLevel(user);

        // =================================================
        // RENDER
        // =================================================
        const renderCheckout = () => {
          return res.render(
            'checkout',
            {
              user,
              product,
              checkoutOptions,
              error: errorMessage,
              notes,
              idemKey,

              // Kept only for compatibility.
              // This is MANUAL discount only.
              effectiveDiscount:
                manualDiscountPercent
            }
          );
        };

        // =================================================
        // STOCK
        // =================================================
        if (deliveryMode !== 'stock') {
          return renderCheckout();
        }

        db.query(
          stockSql,
          [productId],
          (stockErr, stockRows) => {

            product.in_stock =
              (
                !stockErr &&
                stockRows &&
                stockRows.length > 0
              );

            return renderCheckout();
          }
        );
      }
    );
  });
});


app.get('/api-checkout/:id', checkAuth, async (req, res) => {
  const productId = parseInt(req.params.id, 10);
  const error = req.query.error || null;

  const query = (sql, params) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  try {
    const user = req.session.user || null;

    // 1) جلب المنتج
    const sqlSel = "SELECT * FROM selected_api_products WHERE product_id = ? AND active = 1";
    const results = await query(sqlSel, [productId]);

    if (!results || results.length === 0) {
      return res.status(404).send("❌ Product not found or not activated.");
    }

    const product = results[0];

    // ✅ منع العرض لو Out of Stock
    if (Number(product.is_out_of_stock) === 1) {
      return res.status(403).send('This product is currently out of stock.');
    }

    // 2) تجهيز الداتا
    const isQuantity = Number(product.variable_quantity) === 1;

    const unitQty = isQuantity ? Math.max(parseInt(product.unit_quantity || 1, 10) || 1, 1) : undefined;
    const minQty  = isQuantity ? parseInt(product.min_quantity || 1, 10) || 1 : undefined;
    const maxQty  = isQuantity ? parseInt(product.max_quantity || 999999, 10) || 999999 : undefined;

    // السعر الخام (قبل الخصم)
    const rawUnitPrice = parseFloat(product.custom_price || product.unit_price || 0) || 0;

    // ✅ الخصم الفعلي (VIP أو Level)
    const effectiveDiscount = getUserEffectiveDiscount(user);

    // ✅ تطبيق الخصم حسب نوع المنتج
    const fixedFinalPrice = !isQuantity
      ? applyUserDiscount(rawUnitPrice, user)
      : null;

    const discountedUnitPrice = isQuantity
      ? applyUserDiscount(rawUnitPrice, user)
      : undefined;

    const productData = {
      id: product.product_id,
      name: product.custom_name || 'API Product',
      image: product.custom_image || '/images/default-product.png',

      // FIXED: السعر بعد الخصم
      price: isQuantity ? null : Number(fixedFinalPrice).toFixed(2),

      // QUANTITY: unit_price بعد الخصم
      unit_price: isQuantity ? Number(discountedUnitPrice) : undefined,

      unit_quantity: unitQty,
      min_quantity: minQty,
      max_quantity: maxQty,

      requires_player_id: Number(product.player_check) === 1,
      requires_verification: Number(product.requires_verification) === 1,
      variable_quantity: isQuantity,
      unit_label: isQuantity ? (product.unit_label || 'units') : undefined,

      // (اختياري للعرض)
      original_unit_price: Number(rawUnitPrice.toFixed(2)),
      effective_discount: Number(effectiveDiscount || 0)
    };

    // 2.1) حساب أقل كلفة لازمة للطلب (minCost) + canVerify (بعد الخصم)
    const floor = Number(process.env.VERIFY_BALANCE_FLOOR || 0) || 0;
    let minCost = 0;

    if (isQuantity) {
      const uPrice = applyUserDiscount(rawUnitPrice, user); // ✅ بعد الخصم
      const uQty   = Math.max(1, parseInt(product.unit_quantity || 1, 10));
      const mQty   = Math.max(1, parseInt(product.min_quantity || 1, 10));
      const blocks = Math.ceil(mQty / uQty);
      minCost = parseFloat((blocks * uPrice).toFixed(2));
    } else {
      minCost = applyUserDiscount(rawUnitPrice, user); // ✅ بعد الخصم

      // fallback لو السعر صفر
      if (minCost === 0) {
        try {
          const list = await getCachedAPIProducts();
          const apiItem = list.find(p => Number(p.id) === Number(productId));
          if (apiItem) minCost = applyUserDiscount(Number(apiItem.price) || 0, user);
        } catch (_) { /* ignore */ }
      }
    }

    minCost = Math.max(minCost, floor);

    const userBalance = Number(req.session.user?.balance || 0);
    const canVerify = userBalance >= minCost;

    // 3) ولادة idempotency_key وتمريره للواجهة
    const idemKey = uuidv4();
    req.session.idemKey = idemKey;

    const viewData = {
      user,
      product: productData,
      error,
      minCost,
      canVerify,
      idemKey,
      effectiveDiscount
    };

    if (isQuantity) {
      return res.render('api-checkout-quantity', viewData);
    } else {
      return res.render('api-checkout-fixed', viewData);
    }

  } catch (error) {
    console.error("❌ Error in /api-checkout/:id:", error.stack || error.message);
    res.status(500).send("Internal Server Error");
  }
});



function makeSlug(name = '') {
  return (
    String(name)
      .normalize('NFKD')                 // يفكّك الأحرف
      .replace(/[\u0300-\u036f]/g, '')   // يشيل التشكيل
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')       // أي شي غير حرف/رقم → -
      .replace(/^-+|-+$/g, '')           // يشيل - من الأول والآخر
  ) || 'other';
}


app.get('/admin/smm/sync', checkAdmin, async (req, res) => {
  try {
    console.log('🔄 Sync SMM Services Started...');

    const services = await getSmmServices(); // من SMMGEN
    if (!Array.isArray(services)) {
      throw new Error('SMMGEN services response is not an array');
    }

    console.log(`📦 Received ${services.length} services from provider.`);

    // نجلب الكاتيجوري الموجودة
    const existingCats = await query(`
      SELECT id, name
      FROM smm_categories
    `);

    const catMap = new Map(); // name → id
    existingCats.forEach((c) => {
      catMap.set(c.name, c.id);
    });

    // ملاحظة مهمة: هلق ما منعمل UPDATE على name/rate/min/max/category_id/is_active
    const insertCatSql = `
      INSERT INTO smm_categories (name, slug, is_active, sort_order)
      VALUES (?, ?, 0, 0) 
      ON DUPLICATE KEY UPDATE
        name = VALUES(name)
    `;

    const insertServiceSql = `
      INSERT INTO smm_services
        (provider_service_id, category_id, category, name, type, rate, min_qty, max_qty, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
      ON DUPLICATE KEY UPDATE
        -- 👇 ما منعدل شي حساس حتى ما نكسر التعديلات اليدوية
        category = VALUES(category)
    `;

    let insertedCount = 0;
    let skippedBadRate = 0;
    let skippedBadBounds = 0;
    let skippedSeparator = 0;

    await query('START TRANSACTION');

    for (const s of services) {
      const catNameRaw = s.category || 'Other';
      const catName = String(catNameRaw).trim() || 'Other';

      // 1) تأكد أن الكاتيجوري موجودة
      let catId = catMap.get(catName);
      if (!catId) {
        const slug = (typeof makeSlug === 'function')
          ? makeSlug(catName)
          : catName.toLowerCase().replace(/\s+/g, '-');

        const result = await query(insertCatSql, [catName, slug]);
        catId = result.insertId || catId;

        if (!catId) {
          const [row] = await query(
            'SELECT id FROM smm_categories WHERE slug = ? LIMIT 1',
            [slug]
          );
          if (row) catId = row.id;
        }

        if (catId) {
          catMap.set(catName, catId);
        } else {
          console.warn('⚠️ Failed to resolve category id for', catName);
          continue;
        }
      }

      // 2) فلترة بيانات الخدمة
      const providerId = Number(s.service);
      const name = String(s.name || '').trim();
      const providerCategory = String(s.category || '').trim();
      const rawRate = Number(s.rate);
      const minQty = Number(s.min);
      const maxQty = Number(s.max);
      const type = String(s.type || 'default');

      // خدمات الفاصل / العناوين
      if (!name || name.startsWith('- <') || /^-+ *<*/.test(name)) {
        skippedSeparator++;
        console.log('⏩ Skipping separator / dummy service:', providerId, name);
        continue;
      }

      if (!providerId) {
        console.log('⏩ Skipping service with invalid provider id:', s.service, name);
        continue;
      }

      const MAX_RATE = 9999999.99;
      if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate > MAX_RATE) {
        skippedBadRate++;
        console.log('⏩ Skipping service with invalid rate:', {
          providerId,
          name,
          rawRate,
        });
        continue;
      }

      if (
        !Number.isFinite(minQty) ||
        !Number.isFinite(maxQty) ||
        minQty <= 0 ||
        maxQty < minQty
      ) {
        skippedBadBounds++;
        console.log('⏩ Skipping service with invalid min/max:', {
          providerId,
          name,
          minQty,
          maxQty,
        });
        continue;
      }

      const safeRate = rawRate.toFixed(4);

      const params = [
        providerId,        // provider_service_id
        catId,             // category_id (فقط لأول مرة)
        providerCategory,  // category (نص المزود)
        name,              // name (فقط لأول مرة)
        type,              // type
        safeRate,          // rate (فقط لأول مرة)
        minQty,            // min_qty (فقط لأول مرة)
        maxQty,            // max_qty (فقط لأول مرة)
      ];

      await query(insertServiceSql, params);
      insertedCount++;
    }

    await query('COMMIT');

    console.log('✅ SMM Sync done.', {
      inserted: insertedCount,
      skippedBadRate,
      skippedBadBounds,
      skippedSeparator,
    });

    res.send(
      `✔️ Synced SMM services & categories successfully.
       Inserted/updated (new rows): ${insertedCount},
       skipped (rate): ${skippedBadRate},
       skipped (min/max): ${skippedBadBounds},
       skipped (separators): ${skippedSeparator}`
    );
  } catch (err) {
    console.error('❌ SMM Sync Error:', err);
    try {
      await query('ROLLBACK');
    } catch (e) {
      console.error('❌ Failed to rollback SMM sync transaction:', e);
    }
    res.status(500).send('Sync Error');
  }
});






// =============== SOCIAL MEDIA SERVICES (SMMGEN) ===============

app.get('/social-media', async (req, res) => {
  const q = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  try {
    const categories = await q(
      `
      SELECT
        c.id,
        c.name,
        c.slug,
        c.sort_order,
        c.image,
        c.is_active,
        COUNT(s.id) AS service_count
      FROM smm_categories c
      LEFT JOIN smm_services s
        ON s.category_id = c.id
       AND s.is_active = 1
      WHERE c.is_active = 1
      GROUP BY
        c.id, c.name, c.slug, c.sort_order, c.is_active
      ORDER BY
        c.sort_order ASC,
        c.name ASC
      `
    );

    // 👈 هون التعديل المهم
    res.render('social-categories', {
      user: req.session.user || null,
      categories,
      smmCategories: categories
    });
  } catch (err) {
    console.error('❌ /social-media error:', err.message);
    res.status(500).send('Server error');
  }
});



// صفحة خدمات كاتيجوري معيّنة
app.get('/social-media/:slug', async (req, res) => {
  const { slug } = req.params;

  const q = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  try {
    // الكاتيجوري
    const [cat] = await q(
      `SELECT id, name FROM smm_categories WHERE slug = ? AND is_active = 1`,
      [slug]
    );

    if (!cat) {
      return res.status(404).send('Category not found or inactive');
    }

    // الخدمات ضمن هالكاتيجوري
    const services = await q(
      `
      SELECT *
      FROM smm_services
      WHERE category_id = ?
        AND is_active = 1
      ORDER BY rate ASC
      `,
      [cat.id]
    );

    if (!services.length) {
      return res
        .status(404)
        .send('لا توجد خدمات مفعّلة في هذه الفئة حالياً.');
    }

    res.render('social-services', {
      user: req.session.user || null,
      categoryName: cat.name,
      categorySlug: slug,
      services,
    });
  } catch (err) {
    console.error('❌ /social-media/:slug error:', err.message);
    res.status(500).send('Server error');
  }
});

const { createSmmRefill } = require("./services/smmgen"); // تأكد موجودة مع الباقي

app.post('/order-details/:id/refill.json', checkAuth, async (req, res) => {
  const orderId = parseInt(req.params.id, 10);
  const userId  = req.session.user?.id;

  if (!userId) return res.status(401).json({ ok: false, message: 'Unauthorized' });
  if (!orderId) return res.status(400).json({ ok: false, message: 'Bad request' });

  const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
  const PENDING_LOCK_MS = 6 * 60 * 60 * 1000; // 6 ساعات (لـ "task not completed")

  try {
    // 1) Load order + ensure ownership + detect SMM via join
    const [[row]] = await promisePool.query(
      `
      SELECT
        o.id,
        o.userId,
        o.productName,
        o.provider_order_id,
        so.status AS smm_status
      FROM orders o
      LEFT JOIN smm_orders so
        ON so.provider_order_id = o.provider_order_id
      WHERE o.id = ? AND o.userId = ?
      LIMIT 1
      `,
      [orderId, userId]
    );

    if (!row) return res.status(404).json({ ok: false, message: 'Order not found' });

    // ✅ شرط: refill فقط لطلبات SMM
    if (!row.smm_status) {
      return res.status(400).json({ ok: false, message: 'Refill is available for SMM orders only' });
    }

    // ✅ لازم provider order id
    if (!row.provider_order_id) {
      return res.status(400).json({ ok: false, message: 'Missing provider order id' });
    }

    // ✅ منع خدمات NO REFILL
    const pname = String(row.productName || '').toUpperCase();
    if (pname.includes('NO REFILL')) {
      return res.status(400).json({ ok: false, message: 'This service does not support refill (NO REFILL)' });
    }

    // 2) Rate limit: once every 5 days (based on our DB logs)
    const [[last]] = await promisePool.query(
      `
      SELECT created_at, status
      FROM smm_refills
      WHERE order_id = ?
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [orderId]
    );

    if (last?.created_at) {
      const lastMs = new Date(last.created_at).getTime();
      const nextAllowedMs = lastMs + FIVE_DAYS_MS;
      const nowMs = Date.now();

      if (nowMs < nextAllowedMs) {
        const remainingMs = nextAllowedMs - nowMs;

        const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
        const remainingDays  = Math.ceil(remainingHours / 24);

        return res.status(429).json({
          ok: false,
          message: `Refill already requested recently. Try again in ~${remainingDays} day(s) (${remainingHours}h).`,
          refill_next_at: new Date(nextAllowedMs).toISOString(),
          retry_after_seconds: Math.ceil(remainingMs / 1000)
        });
      }
    }

    // 3) Call provider (handle provider-specific errors nicely)
    let providerRefillId = null;

    try {
      // createSmmRefill لازم يكون متسامح:
      // يرجع { refill_id: '...' } أو true أو أي شيء يدل على النجاح
      const result = await createSmmRefill(row.provider_order_id);

      if (result && typeof result === 'object') {
        providerRefillId = result.refill_id || result.refill || result.id || null;
      }
    } catch (err) {
      const msg = String(err?.message || err || '').trim();
      const low = msg.toLowerCase();

      // ✅ مزود: في refill شغال
      if (low.includes('refill task is not completed')) {
        const nextAt = new Date(Date.now() + PENDING_LOCK_MS).toISOString();

        // خزّن محاولة (للتتبع)
        await promisePool.query(
          `
          INSERT INTO smm_refills (order_id, provider_order_id, status)
          VALUES (?, ?, 'pending_provider')
          `,
          [orderId, String(row.provider_order_id)]
        );

        return res.status(409).json({
          ok: false,
          message: 'A refill is already in progress for this order. Please try again later.',
          refill_next_at: nextAt,
          retry_after_seconds: Math.ceil(PENDING_LOCK_MS / 1000)
        });
      }

      // ✅ مزود: الخدمة لا تدعم refill فعليًا
      if (low.includes('refill is disabled')) {
        // اختياري: خزن flag لتخبي زر refill نهائياً لاحقاً
        try {
          await promisePool.query(`UPDATE orders SET refill_disabled = 1 WHERE id = ?`, [orderId]);
        } catch (_) {}

        // خزّن محاولة/حالة
        await promisePool.query(
          `
          INSERT INTO smm_refills (order_id, provider_order_id, status)
          VALUES (?, ?, 'disabled_service')
          `,
          [orderId, String(row.provider_order_id)]
        );

        return res.status(400).json({
          ok: false,
          message: 'Refill is disabled for this service.'
        });
      }

      // أي خطأ آخر من المزود
      return res.status(502).json({
        ok: false,
        message: msg || 'Provider error'
      });
    }

    // 4) Save refill request in our DB
    // إذا عندك عمود provider_refill_id ضيفه، إذا لا موجود عادي رح يفشل؟ لا—نخليه اختياري
    try {
      await promisePool.query(
        `
        INSERT INTO smm_refills (order_id, provider_order_id, status, provider_refill_id)
        VALUES (?, ?, 'requested', ?)
        `,
        [orderId, String(row.provider_order_id), providerRefillId ? String(providerRefillId) : null]
      );
    } catch (_) {
      // fallback إذا ما عندك عمود provider_refill_id
      await promisePool.query(
        `
        INSERT INTO smm_refills (order_id, provider_order_id, status)
        VALUES (?, ?, 'requested')
        `,
        [orderId, String(row.provider_order_id)]
      );
    }

    // (اختياري) append admin_reply
    await promisePool.query(
      `
      UPDATE orders
      SET admin_reply = CONCAT(IFNULL(admin_reply,''), '\n✅ Refill requested successfully')
      WHERE id = ?
      `,
      [orderId]
    );

    // ✅ next allowed time (5 days from now)
    const nextAllowedMs = Date.now() + FIVE_DAYS_MS;

    return res.json({
      ok: true,
      message: 'Refill requested successfully',
      refill_next_at: new Date(nextAllowedMs).toISOString(),
      provider_refill_id: providerRefillId ? String(providerRefillId) : undefined
    });

  } catch (e) {
    console.error('refill.json error:', e?.message || e);
    return res.status(500).json({ ok: false, message: 'Server error' });
  }
});




app.get('/social-checkout/:id', checkAuth, async (req, res) => {
  try {
    const userId = req.session.user?.id;
    if (!userId) return res.redirect('/login');

    const serviceId = parseInt(req.params.id, 10);
    if (!Number.isFinite(serviceId) || serviceId <= 0) {
      return res.redirect('/social-media?error=service_not_found');
    }

    const { error, msg, min, max, link, qty } = req.query;

    const q = (sql, params = []) =>
      new Promise((resolve, reject) =>
        db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
      );

    // 🔹 Fetch service
    const [service] = await q(
      `SELECT s.*, c.name AS category_name
       FROM smm_services s
       LEFT JOIN smm_categories c ON c.id = s.category_id
       WHERE s.id = ? AND s.is_active = 1
       LIMIT 1`,
      [serviceId]
    );

    if (!service) {
      return res.redirect('/social-media?error=service_not_found');
    }

    // 🔹 Fetch user balance
    const [userRow] = await q(
      `SELECT balance FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );

    // ✅ الحل الأساسي: دايمًا key جديد لكل زيارة
    const idemKey = crypto.randomUUID();

    // خزنه بالsession فقط لراحة الـ POST (optional)
    req.session.checkoutIdemKey = idemKey;

    // 🔹 Normalize ranges
    const minQty = Math.max(1, parseInt(service.min_qty || 1, 10));
    const maxQty = Math.max(minQty, parseInt(service.max_qty || minQty, 10));

    // 🔹 Clean inputs
    const safeLink = typeof link === 'string' ? link.trim() : '';
    const safeQty = Number.isFinite(parseInt(qty, 10)) ? parseInt(qty, 10) : '';

    res.render('social-checkout', {
      user: req.session.user,
      service,
      balance: Number(userRow?.balance || 0),

      error: error || null,
      errorMessage: msg || null,

      rangeMin: min || minQty,
      rangeMax: max || maxQty,

      formLink: safeLink,
      formQty: safeQty,

      idemKey // 🔥 جديد كل مرة
    });

  } catch (err) {
    console.error('❌ social-checkout GET error:', err);
    return res.redirect('/social-media?error=server');
  }
});

app.post('/buy-social', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  const rawIdemKey = String(
    req.body.idempotency_key ||
    req.session.checkoutIdemKey ||
    req.session.idemKey ||
    ''
  ).slice(0, 64).trim();

  const serviceId = parseInt(req.body.service_id, 10);
  const qty = parseInt(req.body.quantity, 10);
  const link = String(req.body.link || '').trim();

  const q = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  async function getIdemPayload() {
    if (!rawIdemKey) return null;

    const rows = await q(
      `SELECT response_json
       FROM idempotency_keys
       WHERE user_id = ? AND idem_key = ?
       LIMIT 1`,
      [userId, rawIdemKey]
    );

    const raw = rows?.[0]?.response_json;
    if (!raw) return null;

    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  async function saveIdemPayload(payload) {
    if (!rawIdemKey) return;

    await q(
      `INSERT INTO idempotency_keys (user_id, idem_key, response_json)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE response_json = VALUES(response_json)`,
      [userId, rawIdemKey, JSON.stringify(payload)]
    );
  }

  try {
    // لازم يكون موجود لأن الفورم عم يبعتو دائمًا
    if (!rawIdemKey) {
      return res.redirect(`/social-checkout/${serviceId || ''}?error=missing_idem`);
    }

    // لو نفس الطلب انبعت قبل
    const existingPayload = await getIdemPayload();
if (existingPayload?.success === true && existingPayload?.redirectUrl) {
  return res.redirect(existingPayload.redirectUrl);
}

    // Validate basic input
    if (!Number.isFinite(serviceId) || serviceId <= 0) {
      return res.redirect('/social-media?error=service_not_found');
    }

    if (!link || !Number.isFinite(qty)) {
      return res.redirect(
        `/social-checkout/${serviceId}?error=missing_fields&link=${encodeURIComponent(link || '')}&qty=${encodeURIComponent(req.body.quantity || '')}`
      );
    }

    if (qty <= 0) {
      return res.redirect(
        `/social-checkout/${serviceId}?error=invalid_quantity&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(req.body.quantity || '')}`
      );
    }

    // Fresh user from DB
    let freshUser = req.session.user || null;
    try {
      const [[u]] = await promisePool.query(
        `SELECT * FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );
      if (u) {
        freshUser = u;
        req.session.user = u;
      }
    } catch (_) {}

    // Fetch active SMM service
    const [service] = await q(
      `
      SELECT
        s.*,
        c.name AS category_name
      FROM smm_services s
      LEFT JOIN smm_categories c
        ON c.id = s.category_id
      WHERE s.id = ?
        AND s.is_active = 1
      LIMIT 1
      `,
      [serviceId]
    );

    if (!service) {
      const payload = {
        success: false,
        redirectUrl: `/social-checkout/${serviceId}?error=service_not_found`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    // Quantity range
    const minQty = Math.max(1, parseInt(service.min_qty || 1, 10));
    const maxQty = Math.max(minQty, parseInt(service.max_qty || minQty, 10));

    if (qty < minQty || qty > maxQty) {
      return res.redirect(
        `/social-checkout/${serviceId}?error=range&min=${minQty}&max=${maxQty}&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      );
    }

    // Pricing — no discounts at all
    const rate = Number(service.rate || 0);
    const ratePer = Number(service.rate_per || 1000) || 1000;

    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(ratePer) || ratePer <= 0) {
      const payload = {
        success: false,
        redirectUrl: `/social-checkout/${serviceId}?error=pricing&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    // same formula as checkout page
    const finalTotal = Number(((qty * rate) / ratePer).toFixed(4));

    if (!Number.isFinite(finalTotal) || finalTotal <= 0) {
      const payload = {
        success: false,
        redirectUrl: `/social-checkout/${serviceId}?error=pricing&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    // Check balance before provider request
    const userBalance = Number(freshUser?.balance || 0);
    if (userBalance < finalTotal) {
      const payload = {
        success: false,
        redirectUrl: `/social-checkout/${serviceId}?error=balance&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    // Create provider order first
    let providerOrderId = null;

    try {
      providerOrderId = await createSmmOrder({
        service: String(service.provider_service_id).trim(),
        link,
        quantity: qty
      });
    } catch (err) {
      console.error('❌ buy-social provider error:', err?.response?.data || err?.message || err);

      const payload = {
        success: false,
        redirectUrl:
          `/social-checkout/${serviceId}?error=provider&msg=${encodeURIComponent(err?.message || 'Provider rejected the order')}` +
          `&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    if (!providerOrderId) {
      const payload = {
        success: false,
        redirectUrl:
          `/social-checkout/${serviceId}?error=no_provider_id` +
          `&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    }

    const conn = await promisePool.getConnection();
    let orderId = null;

    try {
      await conn.beginTransaction();

      // Atomic balance deduction
      const [updRes] = await conn.query(
        `UPDATE users
            SET balance = balance - ?
          WHERE id = ? AND balance >= ?`,
        [finalTotal, userId, finalTotal]
      );

      if (!updRes?.affectedRows) {
        await conn.rollback();

        const payload = {
          success: false,
          redirectUrl: `/social-checkout/${serviceId}?error=balance&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
        };
        await saveIdemPayload(payload);
        return res.redirect(payload.redirectUrl);
      }

      // Transaction log
      await conn.query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'debit', ?, ?)`,
        [userId, finalTotal, `Purchase: ${service.name} [SMM]`]
      );

      const orderDetails = `Link: ${link} | Quantity: ${qty}`;

      // Main orders table
      const [orderRes] = await conn.query(
        `
        INSERT INTO orders
          (userId, productName, price, purchaseDate, order_details, status, provider_order_id, provider, source, client_token)
        VALUES
          (?, ?, ?, NOW(), ?, 'Waiting', ?, 'smm', 'api', ?)
        `,
        [
          userId,
          service.name,
          finalTotal,
          orderDetails,
          String(providerOrderId),
          rawIdemKey
        ]
      );

      orderId = orderRes.insertId;

      // SMM tracking table - compatible with your current schema
      await conn.query(
        `
        INSERT INTO smm_orders
          (
            user_id,
            smm_service_id,
            provider_order_id,
            provider_status,
            status,
            quantity,
            delivered_qty,
            remains_qty,
            charge,
            refund_amount,
            link,
            created_at,
            updated_at,
            refunded
          )
        VALUES
          (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), ?)
        `,
        [
          userId,
          service.id,
          String(providerOrderId),
          'pending',
          'Pending',
          qty,
          0,
          qty,
          finalTotal,
          0,
          link,
          0
        ]
      );

      // In-app notification
      await conn.query(
        `INSERT INTO notifications (user_id, message, created_at, is_read)
         VALUES (?, ?, NOW(), 0)`,
        [userId, `✅ تم استلام طلبك (${service.name}) بنجاح. سيتم معالجته قريبًا.`]
      );

      await conn.commit();
    } catch (txErr) {
      try { await conn.rollback(); } catch (_) {}
      console.error('❌ buy-social TX ERROR FULL:', {
  message: txErr?.message,
  code: txErr?.code,
  errno: txErr?.errno,
  sqlMessage: txErr?.sqlMessage,
  sqlState: txErr?.sqlState,
  sql: txErr?.sql,
  stack: txErr?.stack
});

      const payload = {
        success: false,
        redirectUrl: `/social-checkout/${serviceId}?error=server&link=${encodeURIComponent(link)}&qty=${encodeURIComponent(qty)}`
      };
      await saveIdemPayload(payload);
      return res.redirect(payload.redirectUrl);
    } finally {
      conn.release();
    }

    // Refresh session user after successful commit
    try {
      const [[freshAfter]] = await promisePool.query(
        `SELECT * FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );
      if (freshAfter) req.session.user = freshAfter;
    } catch (_) {}

    req.session.pendingOrderId = orderId;

    // Telegram notifications
    try {
      const [urows] = await promisePool.query(
        `SELECT username, telegram_chat_id FROM users WHERE id = ?`,
        [userId]
      );
      const urow = urows?.[0] || null;

      if (urow?.telegram_chat_id) {
        const userMsg =
          `📥 <b>تم استلام طلبك بنجاح</b>\n\n` +
          `🛍️ <b>الخدمة:</b> ${service.name}\n` +
          `📦 <b>الكمية:</b> ${qty}\n` +
          `🔗 <b>الرابط:</b> ${link}\n` +
          `💰 <b>السعر:</b> ${Number(finalTotal).toFixed(4)}$\n` +
          `🧾 <b>رقم الطلب:</b> ${orderId}\n` +
          `📌 <b>الحالة:</b> جاري المعالجة`;

        await sendTelegramMessage(
          urow.telegram_chat_id,
          userMsg,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'HTML', timeoutMs: 15000 }
        );
      }

      const adminChatId = process.env.ADMIN_TELEGRAM_CHAT_ID || '2096387191';
      if (adminChatId) {
        const adminMsg =
          `🆕 <b>طلب SMM جديد!</b>\n\n` +
          `👤 <b>الزبون:</b> ${urow?.username || userId}\n` +
          `🎁 <b>الخدمة:</b> ${service.name}\n` +
          `🗂 <b>الفئة:</b> ${service.category_name || service.category || '-'}\n` +
          `🔢 <b>Service ID:</b> ${service.id}\n` +
          `🆔 <b>Provider Service ID:</b> ${service.provider_service_id}\n` +
          `📦 <b>الكمية:</b> ${qty}\n` +
          `🔗 <b>الرابط:</b> ${link}\n` +
          `💰 <b>السعر:</b> ${Number(finalTotal).toFixed(4)}$\n` +
          `🧾 <b>رقم الطلب:</b> ${orderId}\n` +
          `🏷 <b>Provider Order ID:</b> ${providerOrderId}`;

        await sendTelegramMessage(
          adminChatId,
          adminMsg,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'HTML', timeoutMs: 15000 }
        );
      }
    } catch (tgErr) {
      console.warn('⚠️ Telegram error (buy-social):', tgErr?.message || tgErr);
    }

    const successPayload = {
      success: true,
      redirectUrl: '/processing',
      orderId
    };
    await saveIdemPayload(successPayload);

    return res.redirect('/processing');

  } catch (err) {
    console.error('❌ buy-social error:', err?.response?.data || err?.message || err);
    return res.redirect(`/social-checkout/${encodeURIComponent(req.body.service_id || '')}?error=server`);
  }
});

// =============================================
// 5SIM — Virtual Number Checkout
// =============================================

app.get(
  '/virtual-numbers',
  checkAuth,
  async (req, res) => {
    // منع المتصفح من عرض بيانات قديمة بعد تحديث الخدمات أو الصور
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0'
    });

    try {
      const [rows] = await promisePool.query(
        `
        SELECT
          fs.id,
          fs.product_code,

          COALESCE(
            NULLIF(TRIM(fs.custom_name), ''),
            NULLIF(TRIM(fs.provider_name), ''),
            fs.product_code
          ) AS name,

          COUNT(
            DISTINCT fsi.country_id
          ) AS countries_count,

          MIN(
            fsi.sell_price
          ) AS starting_price,

          /*
           * صورة واحدة للخدمة:
           * نفضّل Featured، ثم Sort Order، ثم أول سجل.
           */
          (
            SELECT fsi_image.store_image

            FROM fivesim_store_items fsi_image

            WHERE fsi_image.service_id = fs.id
              AND fsi_image.is_active = 1
              AND fsi_image.sell_price > 0
              AND fsi_image.store_image IS NOT NULL
              AND TRIM(fsi_image.store_image) <> ''

              /*
               * لا نأخذ صورة من تركيبة غير متوفرة.
               */
              AND EXISTS (
                SELECT 1

                FROM fivesim_prices fp_image

                WHERE fp_image.service_id =
                      fsi_image.service_id

                  AND fp_image.country_id =
                      fsi_image.country_id

                  AND fp_image.is_active = 1

                  AND fp_image.available_count > 0

                  AND COALESCE(
                    fp_image.is_out_of_stock,
                    0
                  ) = 0
              )

            ORDER BY
              fsi_image.is_featured DESC,
              fsi_image.sort_order ASC,
              fsi_image.id ASC

            LIMIT 1
          ) AS card_image,

          MAX(
            COALESCE(fsi.is_featured, 0)
          ) AS is_featured,

          MIN(
            COALESCE(fsi.sort_order, 0)
          ) AS service_sort_order

        FROM fivesim_services fs

        INNER JOIN fivesim_store_items fsi
          ON fsi.service_id = fs.id
         AND fsi.is_active = 1
         AND fsi.sell_price > 0

        /*
         * نستعمل EXISTS بدل JOIN مع الأسعار.
         * لأن كل دولة قد يكون عندها أكثر من Operator،
         * والـJOIN المباشر يكرر الصفوف.
         */
        WHERE EXISTS (
          SELECT 1

          FROM fivesim_prices fp

          WHERE fp.service_id = fsi.service_id
            AND fp.country_id = fsi.country_id
            AND fp.is_active = 1
            AND fp.available_count > 0
            AND COALESCE(
              fp.is_out_of_stock,
              0
            ) = 0
        )

        GROUP BY
          fs.id,
          fs.product_code,
          fs.custom_name,
          fs.provider_name

        ORDER BY
          is_featured DESC,
          service_sort_order ASC,
          name ASC
        `
      );

      const services = rows.map((row) => ({
        id: Number(row.id),

        product_code: String(
          row.product_code || ''
        ),

        name:
          String(
            row.name ||
            row.product_code ||
            'Virtual Number'
          ).trim(),

        countries_count: Math.max(
          0,
          Number(row.countries_count || 0)
        ),

        starting_price: Math.max(
          0,
          Number(row.starting_price || 0)
        ),

        card_image:
          row.card_image
            ? String(row.card_image).trim()
            : null,

        is_featured:
          Number(row.is_featured || 0) === 1,

        sort_order:
          Number(row.service_sort_order || 0)
      }));

      return res.render(
        'virtual-numbers',
        {
          user: req.session.user,
          services
        }
      );

    } catch (error) {
      console.error(
        '❌ GET /virtual-numbers:',
        {
          code: error.code,
          sqlState: error.sqlState,
          message: error.message || error
        }
      );

      return res
        .status(500)
        .send(
          'Failed to load virtual number services'
        );
    }
  }
);

// =============================================
//                  ACTION ROUTES
// =============================================

const bcrypt = require('bcrypt'); // <-- أضف هذا السطر في أعلى ملف server.js
const saltRounds = 10; // درجة تعقيد التشفير



app.set('views', path.join(__dirname, 'views'));

app.get('/register', (req, res) => {
  const error = req.session.error;
  delete req.session.error;
  res.render('register', { error });
});






app.post('/register', (req, res) => {

  // 🛡️ منع requests الفارغة أو غير الصحيحة
  if (!req.body || typeof req.body !== 'object') {
    return res.status(400).send('Invalid request.');
  }

  let { username, email, password, phone } = req.body;

  // 🛡️ التأكد من أنواع وقيم الحقول المطلوبة
  if (
    typeof username !== 'string' ||
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    typeof phone !== 'string' ||
    !username.trim() ||
    !email.trim() ||
    !password ||
    !phone.trim()
  ) {
    req.session.error = "⚠️ يرجى تعبئة جميع الحقول بشكل صحيح.";
    return res.redirect('/register');
  }

  // تنظيف القيم
  username = username.trim();
  email = email.trim().toLowerCase();
  phone = phone.trim();

  // 🛡️ حدود منطقية للأطوال
  if (
    username.length > 50 ||
    email.length > 254 ||
    phone.length > 30 ||
    password.length > 128
  ) {
    req.session.error = "⚠️ إحدى القيم المدخلة أطول من المسموح.";
    return res.redirect('/register');
  }

  // 🛡️ تحقق أساسي من صيغة البريد الإلكتروني
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(email)) {
    req.session.error = "⚠️ البريد الإلكتروني غير صالح.";
    return res.redirect('/register');
  }

  // تحقق من كلمة المرور
  const isPasswordValid =
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /\d/.test(password);

  if (!isPasswordValid) {
    req.session.error =
      "❌ كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف كبير ورقم.";

    return res.redirect('/register');
  }

  // تحقق من التكرار
  const checkSql = `
    SELECT id
    FROM users
    WHERE username = ? OR email = ?
    LIMIT 1
  `;

  db.query(checkSql, [username, email], (err, results) => {

    if (err) {
      console.error("🔴 DB Error:", err);
      req.session.error = "⚠️ حصل خطأ في الخادم.";
      return res.redirect('/register');
    }

    if (results.length > 0) {
      req.session.error =
        "⚠️ اسم المستخدم أو البريد الإلكتروني مستخدم مسبقاً.";

      return res.redirect('/register');
    }

    // تشفير كلمة المرور
    bcrypt.hash(password, saltRounds, (err, hash) => {

      if (err) {
        console.error("🔴 Hash Error:", err);
        req.session.error = "⚠️ خطأ في التشفير.";
        return res.redirect('/register');
      }

      const insertSql = `
        INSERT INTO users (username, email, password, phone)
        VALUES (?, ?, ?, ?)
      `;

      db.query(
        insertSql,
        [username, email, hash, phone],
        (err, result) => {

          if (err) {
            console.error("🔴 Insert Error:", err);
            req.session.error =
              "❌ لم يتم إنشاء الحساب. حاول لاحقاً.";

            return res.redirect('/register');
          }

          // نجاح
          req.session.success =
            "✅ تم إنشاء الحساب بنجاح! سجل دخولك الآن.";

          return res.redirect('/login');
        }
      );
    });
  });
});


app.get('/notifications', checkUser, (req, res) => {
  const userId = req.session.user.id;

  const sql = "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC";
  db.query(sql, [userId], (err, notifications) => {
    if (err) return res.status(500).send("Error loading notifications.");

    // ✅ علّمهم كمقروءين
    const markRead = "UPDATE notifications SET is_read = TRUE WHERE user_id = ?";
    db.query(markRead, [userId], () => {});

    res.render('notifications', {
      notifications,
      unreadCount: 0 // نرسل صفر لأننا علمناهم كمقروءين
    });
  });
});

app.get('/notifications/count', (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.json({ count: 0 });

  const sql = "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = FALSE";
  db.query(sql, [userId], (err, result) => {
    if (err) {
      console.error("❌ Notification Count Error:", err);
      return res.json({ count: 0 });
    }
    res.json({ count: result[0].count });
  });
});

let fiveSimCatalogSyncRunning = false;

app.get(
  '/admin/fivesim/sync',
  checkAdmin,
  async (req, res) => {
    if (fiveSimCatalogSyncRunning) {
      return res.status(409).json({
        success: false,
        message: '5SIM catalog sync is already running.',
      });
    }

    fiveSimCatalogSyncRunning = true;

    try {
      const result = await syncFiveSimCatalog();

      return res.json({
        success: true,
        message: '5SIM catalog synced successfully.',
        data: result,
      });
    } catch (error) {
      return res.status(
        error.httpStatus || 500
      ).json({
        success: false,
        message: error.message || '5SIM sync failed',
      });
    } finally {
      fiveSimCatalogSyncRunning = false;
    }
  }
);


app.get('/admin/balance-requests', checkAdmin, (req, res) => {
  const sql = `
    SELECT balance_requests.*, users.username 
    FROM balance_requests 
    JOIN users ON users.id = balance_requests.user_id 
    ORDER BY created_at DESC
  `;

  db.query(sql, [], (err, requests) => {
    if (err) {
      console.error("❌ DB Error:", err.message);
      return res.status(500).send("Failed to load balance requests.");
    }

    res.render('admin-balance-requests', {
      user: req.session.user,
      requests
    });
  });
});


app.get('/admin/fivesim/test', checkAdmin, async (req, res) => {
  try {
    const profile = await getFiveSimProfile();

    return res.json({
      success: true,
      message: '5SIM connection successful',
      data: {
        id: profile.id,
        vendor: profile.vendor,
        balance: profile.balance,
        frozenBalance: profile.frozenBalance,
        rating: profile.rating,
        defaultCountry: profile.defaultCountry,
        defaultOperator: profile.defaultOperator,
      },
    });
  } catch (error) {
    console.error('❌ 5SIM test error:', {
      message: error.message,
      status: error.httpStatus,
      payload: error.providerPayload,
    });

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

app.get(
  '/admin/fivesim/debug',
  checkAdmin,
  async (req, res) => {
    try {
      const {
        getCountries,
        getProducts,
        getPrices,
      } = require('./services/fivesim');

      const countries = await getCountries();

      const products = await getProducts({
        country: 'usa',
        operator: 'any',
      });

      const prices = await getPrices({
        country: 'usa',
        product: 'telegram',
      });

      const countryEntries =
        Object.entries(countries || {}).slice(0, 3);

      const productEntries =
        Object.entries(products || {}).slice(0, 10);

      return res.json({
        success: true,

        countriesSample:
          Object.fromEntries(countryEntries),

        productsSample:
          Object.fromEntries(productEntries),

        telegramUsaPrices: prices,
      });
    } catch (error) {
      console.error('❌ 5SIM debug error:', {
        message: error.message,
        status: error.httpStatus,
        payload: error.providerPayload,
      });

      return res.status(
        error.httpStatus || 500
      ).json({
        success: false,
        message: error.message,
        payload: error.providerPayload || null,
      });
    }
  }
);


const fetch = require('node-fetch');


app.post('/admin/balance-requests/update/:id', checkAdmin, verifyAdminBalanceCsrf, async (req, res) => {
  const requestId = Number(req.params.id);
  const newStatus = String(req.body.status || '');
  const adminNote = String(req.body.admin_note || '').trim();

  if (!Number.isSafeInteger(requestId) || requestId <= 0) {
    return res.status(400).send('Invalid request ID');
  }

  if (!['pending', 'approved', 'rejected'].includes(newStatus)) {
    return res.redirect('/admin/balance-requests?error=bad_status');
  }

  if (adminNote.length > 2000) {
    return res.status(400).send('Admin note is too long');
  }

  let conn;

  try {
    conn = await promisePool.getConnection();
    await conn.beginTransaction();

    const [[reqRow]] = await conn.query(
      `SELECT id, user_id, amount, status
       FROM balance_requests
       WHERE id = ?
       FOR UPDATE`,
      [requestId]
    );

    if (!reqRow) {
      await conn.rollback();
      return res.redirect('/admin/balance-requests?error=not_found');
    }

    const oldStatus = reqRow.status;

    // An approved request is financially final.
    if (oldStatus === 'approved') {
      await conn.rollback();

      return res.redirect(
        '/admin/balance-requests?error=approved_locked'
      );
    }

    // Avoid unnecessary updates.
    if (oldStatus === newStatus) {
      await conn.rollback();

      return res.redirect(
        '/admin/balance-requests?info=unchanged'
      );
    }

    const amount = Number(reqRow.amount);

    if (
      newStatus === 'approved' &&
      (!Number.isFinite(amount) || amount <= 0)
    ) {
      await conn.rollback();

      return res.redirect(
        '/admin/balance-requests?error=invalid_amount'
      );
    }

    await conn.query(
      `UPDATE balance_requests
       SET status = ?,
           admin_note = ?,
           admin_id = ?,
           decided_at = NOW()
       WHERE id = ?`,
      [
        newStatus,
        adminNote,
        req.session.user.id,
        requestId
      ]
    );

    if (newStatus === 'approved') {
      const [result] = await conn.query(
        `UPDATE users
         SET balance = balance + ?
         WHERE id = ?`,
        [amount, reqRow.user_id]
      );

      if (result.affectedRows !== 1) {
        throw new Error('Balance update failed');
      }
    }

   await conn.commit();

// ==========================================
// Telegram - Balance Request Approved
// ==========================================

if (
  newStatus === 'approved' &&
  process.env.TELEGRAM_BOT_TOKEN
) {

  Promise.resolve()
    .then(async () => {

      const [[customer]] = await promisePool.query(
        `SELECT telegram_chat_id
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [reqRow.user_id]
      );

      if (!customer?.telegram_chat_id) {
        return;
      }

      const telegramMessage =
`<b>💳 تمت الموافقة على طلب شحن رصيدك!</b>

━━━━━━━━━━━━━━━

🧾 <b>رقم الطلب:</b> #${requestId}

✅ <b>الحالة:</b> تمت الموافقة

يمكنك مراجعة رصيدك من خلال حسابك على الموقع.

━━━━━━━━━━━━━━━

💙 شكراً لاستخدامك AK Cell
🌐 https://akcell.store`;

      const result = await sendTelegramMessage(
        customer.telegram_chat_id,
        telegramMessage,
        process.env.TELEGRAM_BOT_TOKEN,
        {
          parseMode: 'HTML',
          timeoutMs: 10000
        }
      );

      if (result === false) {
        console.warn(
          `Telegram approval notification failed #${requestId}`
        );
      }

    })
    .catch(error => {

      console.error(
        'Telegram balance approval notification failed:',
        error.message
      );

    });
}

return res.redirect(
  '/admin/balance-requests?success=1'
);

  } catch (err) {
    if (conn) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error('Balance rollback failed:', rollbackError);
      }
    }

    console.error(
      'POST /admin/balance-requests/update/:id:',
      err
    );

    return res.redirect(
      '/admin/balance-requests?error=server'
    );

  } finally {
    if (conn) conn.release();
  }
});



app.get('/admin/dev/sync-smm', checkAdmin, async (req, res) => {
  try {
    await syncSMM();
    res.send("✅ SMM Services Synced Successfully");
  } catch (err) {
    res.status(500).send("❌ Sync Failed");
  }
});



app.get('/admin/balance-requests', checkAdmin, (req, res) => {
  const sql = `
    SELECT balance_requests.*, users.username 
    FROM balance_requests 
    JOIN users ON users.id = balance_requests.user_id 
    ORDER BY created_at DESC
  `;

  db.query(sql, [], (err, requests) => {
    if (err) {
      console.error("❌ DB Error:", err.message);
      return res.status(500).send("Failed to load balance requests.");
    }

    res.render('admin-balance-requests', {
      user: req.session.user,
      requests
    });
  });
});



// ========== ADMIN – SMM CATEGORIES ==========

/// =============== ADMIN: SMM CATEGORIES ===============

// =============== ADMIN: SMM CATEGORIES ===============
app.get('/admin/smm-categories', checkAdmin, async (req, res) => {
  const user   = req.session.user;
  const search = (req.query.search || '').trim();
  const status = req.query.status || 'all';

  const filters = { search, status };

  try {
    let where = 'WHERE 1=1';
    const params = [];

    // بحث بالاسم + السِلَغ + ID لو كان رقم
    if (search) {
      where += ' AND (name LIKE ? OR slug LIKE ?';
      const like = `%${search}%`;
      params.push(like, like);

      const asId = parseInt(search, 10);
      if (Number.isFinite(asId)) {
        where += ' OR id = ?';
        params.push(asId);
      }
      where += ')';
    }

    // فلتر حالة الكاتيجوري
    if (status === 'active') {
      where += ' AND is_active = 1';
    } else if (status === 'inactive') {
      where += ' AND is_active = 0';
    }

    const categories = await query(
      `
      SELECT id, name, slug, image, sort_order, is_active
FROM smm_categories
      ${where}
      ORDER BY sort_order ASC, name ASC
      LIMIT 500
      `,
      params
    );

    const flash = req.session.adminFlash
      ? { type: 'info', message: req.session.adminFlash }
      : null;
    req.session.adminFlash = null;

    res.render('admin-smm-categories', {
      user,
      categories,
      filters,
      flash,
    });
  } catch (err) {
    console.error('❌ /admin/smm-categories error:', err.message);
    res.status(500).send('Internal server error');
  }
});

function slugifyCategory(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')   // anything not letters/numbers → -
    .replace(/^-+|-+$/g, '')       // trim dashes
    || 'category';
}


app.post('/admin/smm-categories/create', checkAdmin, async (req, res) => {
  try {
    const rawName = String(req.body.name || '').trim();
    const image = String(req.body.image || '').trim();

    let sortOrder = parseInt(req.body.sort_order || '0', 10);
    if (!Number.isFinite(sortOrder)) sortOrder = 0;

    if (!rawName) {
      req.session.adminFlash = 'Category name is required.';
      return res.redirect('/admin/smm-categories');
    }

    const slug = slugifyCategory(rawName);

    await query(
      `
      INSERT INTO smm_categories
        (name, slug, image, sort_order, is_active)
      VALUES (?, ?, ?, ?, 1)

      ON DUPLICATE KEY UPDATE
        name       = VALUES(name),
        image      = VALUES(image),
        sort_order = VALUES(sort_order),
        is_active  = VALUES(is_active)
      `,
      [
        rawName,
        slug,
        image || null,
        sortOrder
      ]
    );

    req.session.adminFlash = 'Category saved successfully.';
    return res.redirect('/admin/smm-categories');

  } catch (err) {
    console.error(
      '❌ /admin/smm-categories/create error:',
      err.message || err
    );

    req.session.adminFlash = 'Error while saving category.';
    return res.redirect('/admin/smm-categories');
  }
});


app.post('/admin/smm-categories/:id/update', checkAdmin, async (req, res) => {
  const catId = parseInt(req.params.id, 10);

  if (!Number.isFinite(catId) || catId <= 0) {
    return res.status(400).send('Bad request');
  }

  try {
    const rawName = String(req.body.name || '').trim();
    const rawSlug = String(req.body.slug || '').trim();
    const image = String(req.body.image || '').trim();

    let sortOrder = parseInt(req.body.sort_order || '0', 10);
    if (!Number.isFinite(sortOrder)) sortOrder = 0;

    if (!rawName) {
      req.session.adminFlash = 'Name cannot be empty.';
      return res.redirect('/admin/smm-categories');
    }

    const slug = rawSlug || slugifyCategory(rawName);

    await query(
      `
      UPDATE smm_categories
      SET
        name = ?,
        slug = ?,
        image = ?,
        sort_order = ?
      WHERE id = ?
      LIMIT 1
      `,
      [
        rawName,
        slug,
        image || null,
        sortOrder,
        catId
      ]
    );

    req.session.adminFlash = 'Category updated.';
    return res.redirect('/admin/smm-categories');

  } catch (err) {
    console.error(
      '❌ /admin/smm-categories/:id/update error:',
      err.message || err
    );

    req.session.adminFlash = 'Update error.';
    return res.redirect('/admin/smm-categories');
  }
});


// UPDATE SMM CATEGORY (name / slug / sort)
app.post('/admin/smm-categories/:id/edit', checkAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    return res.status(400).send('Bad request');
  }

  const { name, slug, sort_order } = req.body;
  const cleanName = (name || '').trim();
  if (!cleanName) {
    req.session.adminFlash = 'Name is required.';
    return res.redirect('/admin/smm-categories');
  }

  const cleanSlug =
    (slug || cleanName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 190) || 'category';

  const sort = parseInt(sort_order || '0', 10) || 0;

  db.query(
    `
    UPDATE smm_categories
    SET name = ?, slug = ?, sort_order = ?
    WHERE id = ? LIMIT 1
    `,
    [cleanName, cleanSlug, sort, id],
    (err) => {
      if (err) {
        console.error('❌ update smm_category:', err.message);
        req.session.adminFlash = 'Failed to update category.';
      } else {
        req.session.adminFlash = 'Category updated.';
      }
      return res.redirect('/admin/smm-categories');
    }
  );
});


app.post('/admin/smm-categories/:id/toggle', checkAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    return res.status(400).send('Bad request');
  }

  db.query(
    'SELECT is_active FROM smm_categories WHERE id = ? LIMIT 1',
    [id],
    (err, rows) => {
      if (err) {
        console.error('❌ toggle smm_category (select):', err.message);
        return res.status(500).send('DB error');
      }
      if (!rows.length) {
        return res.status(404).send('Not found');
      }

      const newStatus = rows[0].is_active ? 0 : 1;

      db.query(
        'UPDATE smm_categories SET is_active = ? WHERE id = ? LIMIT 1',
        [newStatus, id],
        (err2) => {
          if (err2) {
            console.error('❌ toggle smm_category (update):', err2.message);
            return res.status(500).send('DB error');
          }

          req.session.adminFlash = 'Category status updated.';
          return res.redirect('/admin/smm-categories');
        }
      );
    }
  );
});

// bulk enable/disable لكل الخدمات ضمن كاتيجوري معيّنة
app.post('/admin/smm-services/bulk-category', checkAdmin, (req, res) => {
  const { category, action } = req.body;

  if (!category || !['enable', 'disable'].includes(action)) {
    req.session.flash = { type: 'danger', msg: 'Invalid bulk action.' };
    return res.redirect('/admin/smm-services');
  }

  const isActive = action === 'enable' ? 1 : 0;

  db.query(
    'UPDATE smm_services SET is_active = ? WHERE category = ?',
    [isActive, category],
    (err, result) => {
      if (err) {
        console.error('Admin SMM bulk-category error:', err.message);
        req.session.flash = { type: 'danger', msg: 'Bulk update failed.' };
        return res.redirect('/admin/smm-services');
      }

      req.session.flash = {
        type: 'success',
        msg: `Category "${category}" updated (${result.affectedRows} services).`
      };
      res.redirect('/admin/smm-services?cat=' + encodeURIComponent(category));
    }
  );
});

app.post('/admin/smm-services/:id/update-category', checkAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  let { category_id } = req.body;

  if (!Number.isFinite(id)) {
    return res.status(400).send('Bad request');
  }

  if (!category_id || category_id === 'none') {
    category_id = null;
  }

  db.query(
    'UPDATE smm_services SET category_id = ? WHERE id = ?',
    [category_id, id],
    (err) => {
      if (err) {
        console.error('❌ update smm_service category:', err.message);
        return res.status(500).send('DB error');
      }

      const qs = new URLSearchParams({
        q: req.query.q || '',
        category_id: req.query.category_id || 'all',
        status: req.query.status || 'all',
      }).toString();

      res.redirect('/admin/smm-services' + (qs ? `?${qs}` : ''));
    }
  );
});



// Admin: SMM Services list
// =============== ADMIN: SMM SERVICES ===============
app.get('/admin/smm-services', checkAdmin, async (req, res) => {
  const search        = (req.query.search || '').trim();
  const categoryId    = req.query.category_id || 'all';
  const status        = req.query.status || 'all';
  const providerCat   = (req.query.provider_cat || '').trim();
  const onlyUncat     = req.query.only_uncategorized === '1';

  const filters = {
    search,
    category_id: categoryId,
    status,
    provider_cat: providerCat,
    only_uncategorized: onlyUncat ? '1' : '0',
  };

  try {
    const params = [];
    let where = 'WHERE 1=1';

    // البحث
    if (search) {
      where += ' AND (s.name LIKE ? OR s.provider_service_id LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like);
    }

    // فلتر الكاتيجوري بالموقع
    if (categoryId !== 'all') {
      where += ' AND s.category_id = ?';
      params.push(categoryId);
    }

    // فلتر الحالة
    if (status === 'active') {
      where += ' AND s.is_active = 1';
    } else if (status === 'inactive') {
      where += ' AND s.is_active = 0';
    }

    // فلتر "فقط بدون كاتيجوري بالموقع"
    if (onlyUncat) {
      where += ' AND (s.category_id IS NULL OR s.category_id = 0)';
    }

    // فلتر provider category (من عمود s.category)
    if (providerCat) {
      where += ' AND s.category = ?';
      params.push(providerCat);
    }

    const services = await query(
      `
      SELECT
        s.*,
        c.name AS category_name,
        s.category AS provider_category
      FROM smm_services s
      LEFT JOIN smm_categories c
        ON s.category_id = c.id
      ${where}
      ORDER BY s.id DESC
      LIMIT 200
      `,
      params
    );

    // كاتيجوري الموقع
    const categories = await query(
      `
      SELECT id, name
      FROM smm_categories
      WHERE is_active = 1
      ORDER BY sort_order, name
      `
    );

    // لستة provider categories مميزة (من عمود category في smm_services)
    const providerCats = await query(
      `
      SELECT DISTINCT category AS provider_category
      FROM smm_services
      WHERE category IS NOT NULL AND category <> ''
      ORDER BY provider_category ASC
      `
    );

    res.render('admin-smm-services', {
      user: req.session.user,
      services,
      categories,
      providerCats,
      filters,
    });
  } catch (err) {
    console.error('❌ /admin/smm-services error:', err);
    res.status(500).send('Server error');
  }
});

// تفعيل / تعطيل سريع
app.get('/admin/smm-services/:id/toggle', checkAdmin, (req, res) => {
  const serviceId = req.params.id;

  db.query(
    `SELECT is_active FROM smm_services WHERE id = ?`,
    [serviceId],
    (err, rows) => {
      if (err) {
        console.error('❌ Toggle error:', err.message);
        return res.status(500).send('Server error');
      }

      if (!rows.length) {
        return res.status(404).send('Service not found');
      }

      const newStatus = rows[0].is_active ? 0 : 1;

      db.query(
        `UPDATE smm_services SET is_active = ? WHERE id = ?`,
        [newStatus, serviceId],
        err2 => {
          if (err2) {
            console.error('❌ Update error:', err2.message);
            return res.status(500).send('Server error');
          }

          return res.redirect('/admin/smm-services');
        }
      );
    }
  );
});

app.post('/admin/smm-services/bulk-assign', checkAdmin, async (req, res) => {
  const categoryId = Number(req.body.bulk_category_id || 0);
  const selected   = (req.body.selected_ids || '').trim(); // "1,2,3"

  if (!categoryId || !selected) {
    // ما في شي مختار → رجع بس
    return res.redirect('/admin/smm-services');
  }

  let ids = selected.split(',')
    .map(id => Number(id.trim()))
    .filter(id => Number.isInteger(id) && id > 0);

  if (!ids.length) {
    return res.redirect('/admin/smm-services');
  }

  try {
    // mysql2 بيفهم IN (?) مع Array
    await query(
      `UPDATE smm_services
       SET category_id = ?
       WHERE id IN (?)`,
      [categoryId, ids]
    );
  } catch (err) {
    console.error('❌ bulk-assign error:', err);
  }

  res.redirect('/admin/smm-services');
});


// دالة مشتركة لتفعيل/تعطيل خدمة SMM
function toggleSmmService(req, res) {
  const serviceId = parseInt(req.params.id, 10);
  if (!Number.isFinite(serviceId)) {
    return res.status(400).send('Bad request');
  }

  db.query(
    'SELECT is_active FROM smm_services WHERE id = ?',
    [serviceId],
    (err, rows) => {
      if (err) {
        console.error('❌ Toggle error (select):', err.message);
        return res.status(500).send('Server error');
      }

      if (!rows.length) {
        return res.status(404).send('Service not found');
      }

      const newStatus = rows[0].is_active ? 0 : 1;

      db.query(
        'UPDATE smm_services SET is_active = ? WHERE id = ?',
        [newStatus, serviceId],
        (err2) => {
          if (err2) {
            console.error('❌ Toggle error (update):', err2.message);
            return res.status(500).send('Server error');
          }

          return res.redirect('/admin/smm-services');
        }
      );
    }
  );
}

app.get('/admin/smm-services/:id/toggle', checkAdmin, toggleSmmService);
app.post('/admin/smm-services/:id/toggle', checkAdmin, toggleSmmService);

// ====== ADMIN: EDIT SINGLE SMM SERVICE ======

app.get('/admin/smm-services/:id/edit', checkAdmin, (req, res) => {
  const serviceId = parseInt(req.params.id, 10);
  if (!Number.isFinite(serviceId)) {
    return res.status(400).send('Bad request');
  }

  const sqlService = 'SELECT * FROM smm_services WHERE id = ? LIMIT 1';
  const sqlCats = `
    SELECT id, name
    FROM smm_categories
    WHERE is_active = 1
    ORDER BY sort_order ASC, name ASC
  `;

  db.query(sqlService, [serviceId], (err, rows) => {
    if (err) {
      console.error('❌ admin smm edit service:', err.message);
      return res.status(500).send('DB error');
    }
    if (!rows.length) {
      return res.status(404).send('Service not found');
    }
    const service = rows[0];

    db.query(sqlCats, (err2, catRows) => {
      if (err2) {
        console.error('❌ admin smm edit categories:', err2.message);
        return res.status(500).send('DB error');
      }

      res.render('admin-smm-service-edit', {
        user: req.session.user,
        service,
        categories: catRows,
        message: req.query.msg || null,
      });
    });
  });
});


app.post('/admin/smm-services/:id/save', checkAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    return res.status(400).send('Bad request');
  }

  const { name, rate, min_qty, max_qty, category_id, is_active } = req.body;

  const catId = category_id && category_id !== '' ? Number(category_id) : null;
  const numericRate = Number(rate || 0);
  const minQ = parseInt(min_qty || '0', 10) || 0;
  const maxQ = parseInt(max_qty || '0', 10) || 0;
  const activeFlag = is_active === '1' || is_active === 'on' ? 1 : 0;

  db.query(
    `
    UPDATE smm_services
    SET
      name       = ?,
      rate       = ?,
      min_qty    = ?,
      max_qty    = ?,
      category_id = ?,
      is_active  = ?
    WHERE id = ?
    `,
    [name.trim(), numericRate, minQ, maxQ, catId, activeFlag, id],
    (err) => {
      if (err) {
        console.error('❌ update smm_service:', err.message);
        return res.redirect('/admin/smm-services?msg=error');
      }
      res.redirect('/admin/smm-services?msg=updated');
    }
  );
});

app.post('/admin/smm-services/:id/edit', checkAdmin, (req, res) => {
  const serviceId = parseInt(req.params.id, 10);

  if (!Number.isFinite(serviceId) || serviceId <= 0) {
    return res.status(400).send('Bad request');
  }

  const {
    name,
    image,
    category_id,
    rate,
    rate_per,
    min_qty,
    max_qty,
    is_active,
    average_time,
    notes,

    badge_best_price,
    badge_fast_start,
    badge_refill,
    badge_no_refill,
    badge_low_quality,
  } = req.body;

  const catId =
    category_id && category_id !== 'none'
      ? parseInt(category_id, 10)
      : null;

  const numericRate = Number(rate || 0);
  const numericRatePer = Number(rate_per || 1000) || 1000;

  const minQ = parseInt(min_qty || '0', 10) || 0;
  const maxQ = parseInt(max_qty || '0', 10) || 0;

  const activeFlag = is_active === '1' ? 1 : 0;

  const cleanName = String(name || '').trim();
  const cleanImage = String(image || '').trim();
  const avgTime = String(average_time || '').trim();
  const cleanNotes = String(notes || '').trim();

  const bestPriceFlag = badge_best_price ? 1 : 0;
  const fastStartFlag = badge_fast_start ? 1 : 0;
  const refillFlag = badge_refill ? 1 : 0;
  const noRefillFlag = badge_no_refill ? 1 : 0;
  const lowQualityFlag = badge_low_quality ? 1 : 0;

  if (
    !cleanName ||
    !Number.isFinite(numericRate) ||
    numericRate <= 0
  ) {
    return res.redirect(
      `/admin/smm-services/${serviceId}/edit?msg=invalid`
    );
  }

  const sql = `
    UPDATE smm_services
    SET
      name              = ?,
      image             = ?,
      category_id       = ?,
      rate              = ?,
      rate_per          = ?,
      min_qty           = ?,
      max_qty           = ?,
      average_time      = ?,
      notes             = ?,
      is_active         = ?,
      badge_best_price  = ?,
      badge_fast_start  = ?,
      badge_refill      = ?,
      badge_no_refill   = ?,
      badge_low_quality = ?
    WHERE id = ?
    LIMIT 1
  `;

  db.query(
    sql,
    [
      cleanName,
      cleanImage || null,
      catId,
      numericRate,
      numericRatePer,
      minQ,
      maxQ,
      avgTime,
      cleanNotes,
      activeFlag,
      bestPriceFlag,
      fastStartFlag,
      refillFlag,
      noRefillFlag,
      lowQualityFlag,
      serviceId,
    ],
    err => {
      if (err) {
        console.error(
          '❌ update smm service:',
          err.message || err
        );

        return res.status(500).send('DB error');
      }

      return res.redirect(
        `/admin/smm-services/${serviceId}/edit?msg=updated`
      );
    }
  );
});


app.get('/free-fire-section', async (req, res) => {
  try {
    const query = (sql, params) =>
      new Promise((resolve, reject) => {
        db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
      });

    const selectedSql = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'freefire'";
    const selectedProducts = await query(selectedSql);
    const selectedMap = new Map(selectedProducts.map(p => [parseInt(p.product_id), p]));
    const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');


     const apiProducts = await getCachedAPIProducts();

    const finalProducts = apiProducts
      .filter(p => selectedMap.has(p.id))
      .map(p => {
        const custom = selectedMap.get(p.id);
        return {
          id: p.id,
          name: custom.custom_name || p.name,
          image: custom.custom_image || p.image || '/images/default-product.png',
          price: custom.custom_price ? parseFloat(custom.custom_price) : parseFloat(p.price),
          variable_quantity: custom.variable_quantity === 1,
          requires_player_id: p.player_check ? 1 : 0
        };
      });

    res.render('free-fire-section', {
      user: req.session.user,
      products: finalProducts
    });

  } catch (error) {
    console.error("❌ Error loading Free Fire section:", error.message);
    res.status(500).send("Error loading Free Fire products.");
  }
});


// هذا المسار رح يستخدم من خلال AJAX (fetch)


// ✅ تحقّق اللاعب: مسموح فقط إذا الرصيد ≥ أقل كلفة للطلب
app.post('/verify-player', checkAuth, async (req, res) => {
  const { player_id, product_id } = req.body;
  const userId = req.session.user?.id;

  if (!player_id || !product_id) {
    return res.status(400).json({ success: false, message: "Missing player_id or product_id" });
  }

  try {
    // جِب المستخدم + رصيده
    const [userRow] = await promisePool.query(
      "SELECT balance FROM users WHERE id = ? LIMIT 1",
      [userId]
    );
    const userBalance = parseFloat(userRow?.[0]?.balance || 0);

    // جِب إعدادات المنتج المختار (لو موجودة)
    const [selRows] = await promisePool.query(
      "SELECT * FROM selected_api_products WHERE product_id = ? AND active = 1 LIMIT 1",
      [product_id]
    );
    const sel = selRows?.[0];

    // لو ما في تخصيص، استعن بالكاش تبع المزود
    let apiPrice = 0, productType = 'package';
    if (!sel) {
      const list = await getCachedAPIProducts();
      const p = list.find(x => Number(x.id) === Number(product_id));
      if (p) {
        apiPrice = parseFloat(p.price || 0) || 0;
        productType = p.product_type || 'package';
      }
    }

    // احسب أقل كلفة لازمة للطلب
    let minCost = 0;

    if (sel && Number(sel.variable_quantity) === 1) {
      // كمية متغيرة
      const unitPrice = Number(sel.unit_price) || 0;
      const unitQty   = Math.max(1, parseInt(sel.unit_quantity || 1, 10));
      const minQty    = Math.max(1, parseInt(sel.min_quantity || 1, 10));
      const blocks    = Math.ceil(minQty / unitQty);
      minCost = parseFloat((blocks * unitPrice).toFixed(2));
    } else if (sel) {
      // سعر ثابت
      minCost = Number(sel.custom_price || sel.unit_price || apiPrice || 0) || 0;
    } else {
      // ما عندي تخصيص؟ خُد سعر المزود (ثابت)
      minCost = apiPrice;
    }

    // خيار إضافي: أرضية دنيا من .env لو بدك (افتراضي 0)
    const floor = Number(process.env.VERIFY_BALANCE_FLOOR || 0) || 0;
    minCost = Math.max(minCost, floor);

    if (userBalance < minCost) {
      return res.status(403).json({
        success: false,
        reason: 'balance',
        message: `You need at least $${minCost.toFixed(2)} to verify this ID.`
      });
    }

    // ✅ مسموح… كمّل التحقق من المزود
    const result = await verifyPlayerId(product_id, player_id);
    if (result.success === true || result.success === "true") {
      return res.json({
        success: true,
        message: "Player ID is valid.",
        player_name: result.player_name || ""
      });
    } else {
      return res.json({
        success: false,
        message: result.message || "Invalid Player ID."
      });
    }

  } catch (error) {
    console.error("Verification Error:", error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to verify player ID."
    });
  }
});


// GET /search/json?q=...
app.get('/search/json', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json([]);

    const like = `%${q}%`;

    // 1) SQL products
    const sqlProducts = await query(
      `SELECT 
         id,
         name,
         price,
         image,
         main_category AS category,
         sub_category AS subcategory
       FROM products
       WHERE name LIKE ? OR sub_category LIKE ? OR main_category LIKE ?
       LIMIT 100`,
      [like, like, like]
    );

    // 2) API (selected_api_products الفعّالة)
    const apiCustom = await query(
      `SELECT 
         product_id AS id,
         COALESCE(custom_name, NULL) AS custom_name,
         custom_price, custom_image, category,
         variable_quantity, unit_price
       FROM selected_api_products
       WHERE active = 1
         AND (custom_name LIKE ? OR category LIKE ?)
       LIMIT 100`,
      [like, like]
    );

    // تطبيع + روابط
    const results = [
      ...sqlProducts.map(p => ({
        id: p.id,
        title: p.name,
        price: p.price,
        image: p.image || '/images/default-product.png',
        category: p.category,
        subcategory: p.subcategory,
        source: 'sql',
        href: `/checkout/${p.id}`
      })),
      ...apiCustom.map(p => ({
        id: p.id,
        title: p.custom_name || `API Product #${p.id}`,
        price: p.custom_price || p.unit_price || null,
        image: p.custom_image || '/images/default-product.png',
        category: p.category,
        subcategory: null,
        source: 'api',
        href: `/api-checkout/${p.id}`
      })),
    ];

    // ترتيب: الأقرب للاسم أولاً
    const needle = q.toLowerCase();
    results.sort((a, b) => {
      const ai = (a.title||'').toLowerCase().indexOf(needle);
      const bi = (b.title||'').toLowerCase().indexOf(needle);
      return (ai === -1 ? 1e9 : ai) - (bi === -1 ? 1e9 : bi);
    });

    res.json(results.slice(0, 60));
  } catch (e) {
    console.error('❌ /search/json error:', e);
    res.json([]);
  }
});

app.get('/api/out-of-stock', async (req, res) => {
  try {
    const sql = `
      /* 1) API products */
      SELECT
        CAST(product_id AS CHAR) AS id,
        'api' AS source
      FROM selected_api_products
      WHERE is_out_of_stock = 1

      UNION ALL

      /* 2) Normal SQL products */
      SELECT
        CAST(id AS CHAR) AS id,
        'sql' AS source
      FROM products
      WHERE is_out_of_stock = 1
    `;

    db.query(sql, [], (err, rows) => {
      if (err) {
        console.error('❌ OOS API error:', err);
        return res.json([]);
      }

      res.json(
        rows.map(r => ({
          id: String(r.id),
          source: String(r.source)
        }))
      );
    });

  } catch (e) {
    console.error('❌ OOS API fatal error:', e);
    res.json([]);
  }
});



app.post('/buy-quantity-product', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  const rawProductId = String(req.body.productId ?? '').trim();
  const rawQuantity = String(req.body.quantity ?? '').trim();
  const playerId = String(req.body.player_id ?? '').trim();
  const idemKey = String(req.body.idempotency_key ?? '').trim();

  const validInt = v => /^[1-9]\d*$/.test(v) &&
    Number.isSafeInteger(Number(v));

  const productId = validInt(rawProductId)
    ? Number(rawProductId) : null;

  const quantity = validInt(rawQuantity)
    ? Number(rawQuantity) : null;

  const checkoutError = code => res.redirect(
    productId
      ? `/api-checkout/${productId}?error=${code}`
      : '/'
  );

  const query = async (sql, params = []) => {
    const [rows] = await promisePool.query(sql, params);
    return rows;
  };

  const safeText = value => String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/(bearer\s+)\S+/ig, '$1[REDACTED]')
    .slice(0, 200);

  const alertAdmin = async (orderId, message) => {
    console.error('⚠️ DAILY CARD ADMIN ALERT:', {
      orderId, userId, message
    });

    if (!process.env.ADMIN_TELEGRAM_CHAT_ID) return;

    try {
      // Plain text avoids HTML injection from provider errors.
      await sendTelegramMessage(
        process.env.ADMIN_TELEGRAM_CHAT_ID,
        `⚠️ Daily Card Alert\n` +
        `Order: ${orderId ?? 'N/A'}\n` +
        `User: ${userId}\n` +
        `Details: ${safeText(message)}\n` +
        `Review before retrying or refunding.`,
        process.env.TELEGRAM_BOT_TOKEN,
        { timeoutMs: 15000 }
      );
    } catch (e) {
      console.error('Admin Telegram failed:', e.message);
    }
  };

  const providerOrderIdFrom = data => {
    if (!data || typeof data !== 'object') return null;

    const id =
      data.id ??
      data.data?.id ??
      data.order_id ??
      data.data?.order_id ??
      null;

    return id == null || String(id).trim() === ''
      ? null : String(id).trim();
  };

  const providerReason = data => {
    if (typeof data === 'string') return safeText(data);

    return safeText(
      data?.message ??
      data?.detail ??
      data?.error?.message ??
      data?.error ??
      data?.data?.message ??
      ''
    );
  };


const getProviderErrorCode = data => {
  if (!data || typeof data !== 'object') return null;

  const direct = String(
    data.error_code ?? data.data?.error_code ?? ''
  ).trim().toUpperCase();

  const raw = [
    data.error,
    data.message,
    data.detail,
    data.data?.error
  ]
    .filter(v => typeof v === 'string')
    .join(' ');

  // Extract the real code from nested ErrorDetail.
  const match = raw.match(
    /['"]error_code['"]\s*:\s*ErrorDetail\(\s*string=['"]([A-Z][A-Z0-9_]*)['"]/i
  );

  const nestedCode = match
    ? match[1].toUpperCase()
    : null;

  // Confirmed explicit insufficient-balance code.
  if (
    direct === 'INSUFFICIENT_BALANCE' ||
    nestedCode === 'INSUFFICIENT_BALANCE'
  ) {
    return 'INSUFFICIENT_BALANCE';
  }

  // Do not classify Arabic message alone as final rejection.
  return nestedCode || direct || null;
};


  // Only known, final provider rejection codes are
  // eligible for automatic cancellation.
  //
  // Add more codes only after verifying their meaning
  // against actual Daily Card responses.
  const FINAL_REJECTION_CODES = new Set([
    'INSUFFICIENT_BALANCE'
  ]);

  const isDefiniteRejection = (data, httpStatus) => {
    if (!data || typeof data !== 'object') return false;
    if (providerOrderIdFrom(data) !== null) return false;

    const code = getProviderErrorCode(data);

    // Explicit provider rejection takes precedence over
    // HTTP 500 for this confirmed Daily Card error code.
    if (code && FINAL_REJECTION_CODES.has(code)) {
      return true;
    }

    // Network failures, timeouts, 5xx and retryable
    // HTTP errors are not automatically refundable.
    if (
      httpStatus == null ||
      httpStatus >= 500 ||
      [408, 409, 425, 429].includes(httpStatus)
    ) {
      return false;
    }

    const state = String(
      data.status ?? data.data?.status ?? ''
    ).toLowerCase();

    // For other provider responses, only explicit
    // terminal rejection is accepted.
    return ['rejected', 'declined', 'refused'].includes(state);
  };

  const idemPayload = (state, extra = {}) => JSON.stringify({
    state,
    productId,
    quantity,
    playerId,
    ...extra
  });

  const updateIdemState = async (orderId, state, extra = {}) => {
    const result = await query(
      `UPDATE idempotency_keys
       SET response_json = ?
       WHERE user_id = ?
         AND idem_key = ?
         AND order_id = ?`,
      [idemPayload(state, extra), userId, idemKey, orderId]
    );

    if (result.affectedRows !== 1) {
      throw new Error('Idempotency update failed');
    }
  };

  /*
   * Final rejection:
   * - Restore customer balance
   * - Remove purchase debit transaction
   * - Detach idempotency key
   * - Delete local order
   *
   * Everything happens in one MySQL transaction.
   */
  const cancelRejectedAttempt = async (orderId, reason, code) => {
    const conn = await promisePool.getConnection();
    let txStarted = false;
    let commitAttempted = false;

    try {
      await conn.beginTransaction();
      txStarted = true;

      const [orders] = await conn.query(
        `SELECT id, userId, price, status, provider_order_id
         FROM orders
         WHERE id = ? AND userId = ?
         FOR UPDATE`,
        [orderId, userId]
      );

      const order = orders[0];

      if (
        !order ||
        order.status !== 'Waiting' ||
        order.provider_order_id != null
      ) {
        throw new Error(
          'Order changed or is not eligible for cancellation'
        );
      }

      const [keys] = await conn.query(
        `SELECT id, response_json
         FROM idempotency_keys
         WHERE user_id = ?
           AND idem_key = ?
           AND order_id = ?
         FOR UPDATE`,
        [userId, idemKey, orderId]
      );

      if (keys.length !== 1) {
        throw new Error('Idempotency record missing');
      }

      const payload = JSON.parse(
        keys[0].response_json || '{}'
      );

      if (payload.state !== 'sending') {
        throw new Error(
          'Idempotency state changed; cancellation blocked'
        );
      }

      const amount = Number(order.price);

      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Invalid order amount');
      }

      // This route creates exactly one debit transaction.
      // Verify it before removing the purchase.
      const [debits] = await conn.query(
        `SELECT type, amount
         FROM transactions
         WHERE order_id = ?
         FOR UPDATE`,
        [orderId]
      );

      if (
        debits.length !== 1 ||
        debits[0].type !== 'debit' ||
        Math.abs(Number(debits[0].amount) - amount) > 0.001
      ) {
        throw new Error(
          'Unexpected transaction history; manual review required'
        );
      }

      // Restore the balance once.
      const [credited] = await conn.query(
        `UPDATE users
         SET balance = balance + ?
         WHERE id = ?`,
        [amount, userId]
      );

      if (credited.affectedRows !== 1) {
        throw new Error('Balance restoration failed');
      }

      // Keep the key so the same checkout attempt
      // cannot be submitted again.
      const [keyUpdated] = await conn.query(
        `UPDATE idempotency_keys
         SET order_id = NULL,
             response_json = ?
         WHERE id = ?
           AND order_id = ?`,
        [
          idemPayload('rejected', {
            previousOrderId: orderId,
            errorCode: code || 'EXPLICIT_REJECTION',
            reason: safeText(reason),
            refunded: true
          }),
          keys[0].id,
          orderId
        ]
      );

      if (keyUpdated.affectedRows !== 1) {
        throw new Error('Could not detach idempotency key');
      }

      // transactions.order_id has NO ACTION FK.
      // Delete the debit before deleting the order.
      const [deletedTx] = await conn.query(
        `DELETE FROM transactions
         WHERE order_id = ?
           AND user_id = ?
           AND type = 'debit'`,
        [orderId, userId]
      );

      if (deletedTx.affectedRows !== 1) {
        throw new Error('Debit deletion failed');
      }

      // Remove the initial "order registered" notification
      // created by this route.
      const notificationText =
        `✅ تم تسجيل طلبك`;

      await conn.query(
        `DELETE FROM notifications
         WHERE user_id = ?
           AND message LIKE ?
           AND is_read = 0`,
        [userId, `${notificationText}%رقم #${orderId}.%`]
      );

      const [deletedOrder] = await conn.query(
        `DELETE FROM orders
         WHERE id = ?
           AND userId = ?
           AND status = 'Waiting'
           AND provider_order_id IS NULL`,
        [orderId, userId]
      );

      if (deletedOrder.affectedRows !== 1) {
        throw new Error('Order deletion failed');
      }

      commitAttempted = true;
      await conn.commit();
      txStarted = false;

      console.log('✅ DAILY CARD REJECTION CANCELLED:', {
        orderId,
        userId,
        amount,
        code,
        balanceRestored: true,
        orderDeleted: true
      });

      return true;

    } catch (err) {
      if (txStarted) {
        try {
          await conn.rollback();
        } catch (rollbackErr) {
          console.error(
            '❌ Cancellation rollback failed:',
            rollbackErr.message
          );
        }
      }

      console.error('❌ DAILY CARD CANCELLATION FAILED:', {
        orderId,
        error: err.message,
        commitAttempted
      });

      return false;

    } finally {
      conn.release();
    }
  };

  let orderId = null;
  let reservationCommitted = false;

  try {
    // ==================================================
    // 1. VALIDATION
    // ==================================================

    if (!productId || !quantity) {
      return checkoutError('invalid_quantity');
    }

    if (!/^[a-zA-Z0-9_-]{16,64}$/.test(idemKey)) {
      return checkoutError('server');
    }

    if (playerId.length > 255) {
      return checkoutError('missing_player');
    }

    // ==================================================
    // 2. PRODUCT
    // ==================================================

    const products = await query(
      `SELECT *
       FROM selected_api_products
       WHERE product_id = ?
         AND active = 1
         AND variable_quantity = 1
       LIMIT 1`,
      [productId]
    );

    const product = products[0];

    if (!product) return checkoutError('notfound');

    if (Number(product.is_out_of_stock) === 1) {
      return checkoutError('out_of_stock');
    }

    const unitQty = Number(product.unit_quantity ?? 1);

    const unitPrice = Number(
      product.custom_price || product.unit_price || 0
    );

    const minQty = Number(product.min_quantity ?? 1);
    const maxQty = Number(product.max_quantity ?? 999999);

    if (
      !Number.isSafeInteger(unitQty) ||
      unitQty <= 0 ||
      !Number.isFinite(unitPrice) ||
      unitPrice <= 0 ||
      !Number.isSafeInteger(minQty) ||
      !Number.isSafeInteger(maxQty) ||
      quantity < minQty ||
      quantity > maxQty
    ) {
      return checkoutError('invalid_quantity');
    }

    // ==================================================
    // 3. PLAYER VERIFICATION
    // ==================================================

    const requiresPlayerId =
      Number(product.player_check) === 1;

    const requiresVerification =
      Number(product.requires_verification) === 1;

    if (
      (requiresPlayerId || requiresVerification) &&
      !playerId
    ) {
      return checkoutError('missing_player');
    }

    if (requiresVerification) {
      try {
        const result = await verifyPlayerId(
          productId,
          playerId
        );

        if (!result?.success) {
          return checkoutError('verify');
        }
      } catch (err) {
        console.error(
          '❌ Player verification failed:',
          err.message
        );
        return checkoutError('verify');
      }
    }

    // ==================================================
    // 4. PRICE
    // ==================================================

    const totalCents = Math.round(
      (quantity * unitPrice * 100) / unitQty
    );

    if (
      !Number.isSafeInteger(totalCents) ||
      totalCents <= 0
    ) {
      return checkoutError('pricing');
    }

    const finalTotal = totalCents / 100;

    const productName =
      product.custom_name || `API Product ${productId}`;

    const orderDetails = playerId
      ? `User ID: ${playerId}, Quantity: ${quantity}`
      : `Quantity: ${quantity}`;

    // ==================================================
    // 5. CREATE LOCAL ORDER + DEBIT
    // ==================================================

    const conn = await promisePool.getConnection();

    let duplicate = false;
    let txStarted = false;
    let commitAttempted = false;

    try {
      await conn.beginTransaction();
      txStarted = true;

      try {
        await conn.query(
          `INSERT INTO idempotency_keys
             (user_id, idem_key, response_json)
           VALUES (?, ?, ?)`,
          [
            userId,
            idemKey,
            idemPayload('reserved')
          ]
        );
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;

        const [existingRows] = await conn.query(
          `SELECT order_id, response_json
           FROM idempotency_keys
           WHERE user_id = ?
             AND idem_key = ?
           LIMIT 1`,
          [userId, idemKey]
        );

        const existing = existingRows[0];

        if (!existing) {
          throw new Error('Duplicate key record missing');
        }

        const previous = JSON.parse(
          existing.response_json || '{}'
        );

        if (
          previous.productId !== productId ||
          previous.quantity !== quantity ||
          previous.playerId !== playerId
        ) {
          await conn.rollback();
          txStarted = false;
          return checkoutError('server');
        }

        duplicate = true;
        orderId = existing.order_id;
      }

      if (!duplicate) {
        const [balanceResult] = await conn.query(
          `UPDATE users
           SET balance = balance - ?
           WHERE id = ?
             AND balance >= ?`,
          [finalTotal, userId, finalTotal]
        );

        if (balanceResult.affectedRows !== 1) {
          await conn.rollback();
          txStarted = false;
          return checkoutError('balance');
        }

        const [orderResult] = await conn.query(
          `INSERT INTO orders
           (
             userId,
             productName,
             price,
             purchaseDate,
             order_details,
             status,
             provider_order_id,
             provider,
             source,
             client_token
           )
           VALUES
           (?, ?, ?, NOW(), ?, 'Waiting',
            NULL, 'dailycard', 'api', ?)`,
          [
            userId,
            productName,
            finalTotal,
            orderDetails,
            idemKey
          ]
        );

        orderId = orderResult.insertId;

        await conn.query(
          `INSERT INTO transactions
             (user_id, order_id, type, amount, reason)
           VALUES (?, ?, 'debit', ?, ?)`,
          [
            userId,
            orderId,
            finalTotal,
            `Purchase: ${productName}`
          ]
        );

        const [linked] = await conn.query(
          `UPDATE idempotency_keys
           SET order_id = ?
           WHERE user_id = ?
             AND idem_key = ?`,
          [orderId, userId, idemKey]
        );

        if (linked.affectedRows !== 1) {
          throw new Error('Idempotency link failed');
        }

        await conn.query(
          `INSERT INTO notifications
             (user_id, message, created_at, is_read)
           VALUES (?, ?, NOW(), 0)`,
          [
            userId,
            `✅ تم تسجيل طلبك (${productName}) رقم #${orderId}. سيتم معالجته قريبًا.`
          ]
        );
      }

      commitAttempted = true;
      await conn.commit();
      txStarted = false;
      reservationCommitted = true;

    } catch (err) {
      if (txStarted) {
        try {
          await conn.rollback();
        } catch (e) {
          console.error('Reservation rollback failed:', e);
        }
      }

      console.error('❌ Quantity reservation error:', err);

      if (commitAttempted) {
        await alertAdmin(
          orderId,
          'Database commit outcome uncertain'
        );
        return res.redirect('/processing');
      }

      return checkoutError('server');

    } finally {
      conn.release();
    }

    // Never submit the same checkout attempt twice.
    if (duplicate) {
      if (!orderId) {
        return checkoutError('provider_unavailable');
      }

      req.session.pendingOrderId = orderId;
      return res.redirect('/processing');
    }

    req.session.pendingOrderId = orderId;

    // ==================================================
    // 6. MARK SENDING
    // ==================================================

    try {
      await updateIdemState(orderId, 'sending');
    } catch (err) {
      await alertAdmin(
        orderId,
        `Could not mark sending: ${err.message}`
      );
      return res.redirect('/processing');
    }

    // ==================================================
    // 7. CALL DAILY CARD ONCE
    // ==================================================

    let providerResponse = null;
    let providerHttpStatus = null;
    let providerOrderId = null;
    let axiosCode = null;

    try {
      const body = {
        product: productId,
        quantity,
        ...(playerId ? { account_id: playerId } : {})
      };

      const response = await dailycardAPI.post(
        '/api-keys/orders/create/',
        body
      );

      providerResponse = response.data;
      providerHttpStatus = response.status ?? null;
      providerOrderId = providerOrderIdFrom(
        providerResponse
      );

    } catch (err) {
      providerResponse = err?.response?.data ?? null;
      providerHttpStatus = err?.response?.status ?? null;
      providerOrderId = providerOrderIdFrom(
        providerResponse
      );
      axiosCode = err?.code ?? null;

      console.error('❌ DAILY CARD API ERROR:', {
        localOrderId: orderId,
        httpStatus: providerHttpStatus,
        axiosCode,
        providerCode: getProviderErrorCode(
          providerResponse
        ),
        providerMessage: providerReason(
          providerResponse
        )
      });
    }

    // ==================================================
    // 8. PROVIDER DID NOT RETURN AN ORDER ID
    // ==================================================

    if (!providerOrderId) {
      const errorCode = getProviderErrorCode(
        providerResponse
      );

      const reason = providerReason(providerResponse);

      const rejected = isDefiniteRejection(
        providerResponse,
        providerHttpStatus
      );

      console.error('⚠️ DAILY CARD PROVIDER RESULT:', {
        orderId,
        httpStatus: providerHttpStatus,
        axiosCode,
        providerCode: errorCode,
        providerMessage: reason,
        classification: rejected
          ? 'EXPLICIT_REJECTION'
          : 'UNKNOWN'
      });

      if (rejected) {
        const cancelled = await cancelRejectedAttempt(
          orderId,
          reason,
          errorCode
        );

        if (cancelled) {
          req.session.pendingOrderId = null;

          console.log('✅ DAILY CARD FINAL REJECTION:', {
            orderId,
            code: errorCode,
            customerBalanceRestored: true
          });

          // No order exists after successful cancellation.
          // Do not disclose provider balance to customer.
          return checkoutError('provider_unavailable');
        }

        // Cancellation failed: preserve local order
        // for manual investigation.
        await alertAdmin(
          orderId,
          `FINAL REJECTION but cancellation NOT confirmed. ` +
          `Code: ${errorCode || 'N/A'}`
        );

        return res.redirect('/processing');
      }

      // Timeout, unknown HTTP 500, network failure,
      // or response without a reliable provider result.
      try {
        await updateIdemState(orderId, 'unknown', {
          errorCode: errorCode || axiosCode || 'UNKNOWN',
          httpStatus: providerHttpStatus,
          providerMessage: reason
        });
      } catch (err) {
        console.error(
          '❌ Could not save unknown state:',
          orderId,
          err.message
        );
      }

      await alertAdmin(
        orderId,
        `Provider result UNKNOWN. ` +
        `HTTP: ${providerHttpStatus ?? 'N/A'}, ` +
        `Code: ${errorCode || axiosCode || 'N/A'}, ` +
        `Reason: ${reason || 'Not supplied'}`
      );

      return res.redirect('/processing');
    }

    // ==================================================
    // 9. PROVIDER ACCEPTED: SAVE PROVIDER ORDER ID
    // ==================================================

    const conn2 = await promisePool.getConnection();
    let tx2Started = false;
    let commit2Attempted = false;
    let providerSaved = false;

    try {
      await conn2.beginTransaction();
      tx2Started = true;

      const [updated] = await conn2.query(
        `UPDATE orders
         SET provider_order_id = ?
         WHERE id = ?
           AND userId = ?
           AND status = 'Waiting'
           AND provider_order_id IS NULL`,
        [providerOrderId, orderId, userId]
      );

      if (updated.affectedRows !== 1) {
        throw new Error(
          'Local order changed before provider ID save'
        );
      }

      const [keyUpdated] = await conn2.query(
        `UPDATE idempotency_keys
         SET response_json = ?
         WHERE user_id = ?
           AND idem_key = ?
           AND order_id = ?`,
        [
          idemPayload('submitted', {
            providerOrderId
          }),
          userId,
          idemKey,
          orderId
        ]
      );

      if (keyUpdated.affectedRows !== 1) {
        throw new Error('Idempotency update failed');
      }

      commit2Attempted = true;
      await conn2.commit();
      tx2Started = false;
      providerSaved = true;

    } catch (err) {
      if (tx2Started) {
        try {
          await conn2.rollback();
        } catch (e) {
          console.error('Provider save rollback failed:', e);
        }
      }

      await alertAdmin(
        orderId,
        `Provider accepted order ${providerOrderId}, ` +
        `but local save failed or is uncertain. ` +
        `Commit attempted: ${commit2Attempted}. ` +
        err.message
      );

    } finally {
      conn2.release();
    }

    if (!providerSaved) {
      return res.redirect('/processing');
    }

    // ==================================================
    // 10. REFRESH USER SESSION
    // ==================================================

    let freshUser = null;

    try {
      const users = await query(
        'SELECT * FROM users WHERE id = ? LIMIT 1',
        [userId]
      );

      freshUser = users[0] || null;

      if (freshUser) {
        req.session.user = freshUser;
      }

    } catch (err) {
      console.warn(
        'Session refresh failed:',
        err.message
      );
    }

    // ==================================================
    // 11. TELEGRAM NOTIFICATIONS
    // ==================================================

    try {
      const urow = freshUser || req.session.user;

      if (urow?.telegram_chat_id) {
        await sendTelegramMessage(
          urow.telegram_chat_id,
          `📥 <b>تم استلام طلبك بنجاح</b>\n\n` +
          `🛍️ <b>المنتج:</b> ${productName}\n` +
          `🔢 <b>الكمية:</b> ${quantity}\n` +
          `💰 <b>السعر:</b> ${finalTotal.toFixed(2)}$\n` +
          `📌 <b>الحالة:</b> جاري المعالجة`,
          process.env.TELEGRAM_BOT_TOKEN,
          {
            parseMode: 'HTML',
            timeoutMs: 15000
          }
        );
      }

      if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
        await sendTelegramMessage(
          process.env.ADMIN_TELEGRAM_CHAT_ID,
          `🆕 <b>طلب جديد (API Quantity)!</b>\n` +
          `🧾 <b>رقم الطلب:</b> #${orderId}\n` +
          `🔗 <b>Daily Card ID:</b> ${providerOrderId}\n` +
          `👤 <b>الزبون:</b> ${urow?.username || userId}\n` +
          `🎁 <b>المنتج:</b> ${productName}\n` +
          `📦 <b>الكمية:</b> ${quantity}\n` +
          `💰 <b>السعر:</b> ${finalTotal.toFixed(2)}$`,
          process.env.TELEGRAM_BOT_TOKEN,
          {
            parseMode: 'HTML',
            timeoutMs: 15000
          }
        );
      }

    } catch (err) {
      console.warn(
        'Telegram notification error:',
        err.message
      );
    }

    // ==================================================
    // 12. SUCCESSFUL SUBMISSION
    // ==================================================

    return res.redirect('/processing');

  } catch (err) {
    console.error(
      '❌ Quantity Order Error:',
      err?.message || err
    );

    if (reservationCommitted || orderId) {
      await alertAdmin(
        orderId,
        `Unexpected error after local reservation: ${err.message}`
      );

      req.session.pendingOrderId = orderId;
      return res.redirect('/processing');
    }

    return checkoutError('server');
  }
});










app.post('/login', loginLimiter, async (req, res) => {

  // 🛡️ Reject malformed/empty requests safely
  if (!req.body || typeof req.body !== 'object') {
    return res.status(400).json({
      success: false,
      message: 'Invalid request.'
    });
  }

  const { login_identifier, password, captcha } = req.body;

  // 🛡️ Required fields validation
  if (
    typeof login_identifier !== 'string' ||
    typeof password !== 'string' ||
    !login_identifier.trim() ||
    !password
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid login request.'
    });
  }

  // Initialize loginAttempts if not set
  if (!req.session.loginAttempts) req.session.loginAttempts = 0;

  // If attempts ≥ 3, require reCAPTCHA validation
  if (req.session.loginAttempts >= 3) {
    if (!captcha) {
      return res.status(403).json({
        success: false,
        message: "Please verify reCAPTCHA.",
        showCaptcha: true
      });
    }

    try {
      const verifyRes = await axios.post(
        `https://www.google.com/recaptcha/api/siteverify?secret=${process.env.RECAPTCHA_SECRET_KEY}&response=${captcha}`
      );

      if (!verifyRes.data.success) {
        return res.status(403).json({
          success: false,
          message: "reCAPTCHA verification failed.",
          showCaptcha: true
        });
      }
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Error verifying reCAPTCHA.",
        showCaptcha: true
      });
    }
  }

  // Attempt to find user and check password
  const sql = `SELECT * FROM users WHERE email = ? OR username = ?`;

  db.query(sql, [login_identifier.trim(), login_identifier.trim()], (err, results) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: 'Database error.'
      });
    }

    if (results.length > 0) {
      const user = results[0];

      bcrypt.compare(password, user.password, (err, isMatch) => {

        if (err) {
          return res.status(500).json({
            success: false,
            message: 'Authentication error.'
          });
        }

  
if (isMatch) {
  // Create a fresh session after successful authentication
  return req.session.regenerate((sessionErr) => {
    if (sessionErr) {
      console.error('Session regeneration failed:', sessionErr);

      return res.status(500).json({
        success: false,
        message: 'Unable to complete login. Please try again.'
      });
    }

    req.session.user = user;
    req.session.justLoggedIn = true;
    req.session.loginAttempts = 0;

    // Save the new session before responding
    req.session.save((saveErr) => {
      if (saveErr) {
        console.error('Session save failed:', saveErr);

        return req.session.destroy(() => {
          res.status(500).json({
            success: false,
            message: 'Unable to save login session. Please try again.'
          });
        });
      }

      return res.json({
        success: true,
        redirectUrl: '/'
      });
    });
  });
}else {
          req.session.loginAttempts += 1;

          return res.status(401).json({
            success: false,
            message: '❌ Incorrect email or password.',
            showCaptcha: req.session.loginAttempts >= 3
          });
        }
      });

    } else {
      req.session.loginAttempts += 1;

      return res.status(401).json({
        success: false,
        message: '❌ Incorrect email or password.',
        showCaptcha: req.session.loginAttempts >= 3
      });
    }
  });
});


app.get('/profile', checkAuth, (req, res) => {
  const userId = req.session.user.id;

  db.query(
    "SELECT telegram_chat_id FROM users WHERE id=? LIMIT 1",
    [userId],
    (err, rows) => {
      if (err) {
        console.error("❌ profile telegram fetch:", err.message);
        return res.render('profile', { user: req.session.user, telegramLinked: false });
      }

      const telegramLinked = !!rows?.[0]?.telegram_chat_id;

      // إذا بتحب، حدّث session كمان
      req.session.user.telegram_chat_id = rows?.[0]?.telegram_chat_id || null;

      res.render('profile', {
        user: req.session.user,
        telegramLinked
      });
    }
  );
});

app.post('/profile/link-telegram', checkAuth, (req, res) => {
  const userId = req.session.user.id;
  const code = String(req.body.code || '').trim();

  if (!/^\d{6}$/.test(code)) {
    return res.redirect('/profile?tg=invalid_code');
  }

  db.query(
    "SELECT chat_id, expires_at FROM telegram_link_codes WHERE code=? LIMIT 1",
    [code],
    (err, rows) => {
      if (err) {
        console.error("❌ tg code lookup:", err.message);
        return res.redirect('/profile?tg=db_error');
      }

      if (!rows || rows.length === 0) {
        return res.redirect('/profile?tg=code_not_found');
      }

      const { chat_id, expires_at } = rows[0];
      if (Date.now() > new Date(expires_at).getTime()) {
        return res.redirect('/profile?tg=expired');
      }

      db.query(
        "UPDATE users SET telegram_chat_id=? WHERE id=?",
        [chat_id, userId],
        (err2) => {
          if (err2) {
            console.error("❌ tg link update:", err2.message);
            return res.redirect('/profile?tg=link_failed');
          }

          // احذف الكود بعد الاستعمال
          db.query("DELETE FROM telegram_link_codes WHERE code=?", [code], () => {});
          req.session.user.telegram_chat_id = chat_id;

          return res.redirect('/profile?tg=linked');
        }
      );
    }
  );
});


app.post('/profile/unlink-telegram', checkAuth, (req, res) => {
  const userId = req.session.user.id;

  db.query(
    "UPDATE users SET telegram_chat_id=NULL WHERE id=?",
    [userId],
    (err) => {
      if (err) {
        console.error("❌ tg unlink:", err.message);
        return res.redirect('/profile?tg=unlink_failed');
      }

      req.session.user.telegram_chat_id = null;
      res.redirect('/profile?tg=unlinked');
    }
  );
});


// مسار لتحديث اسم المستخدم
app.post('/profile/update-username', checkAuth, (req, res) => {
    const newUsername = req.body.newUsername;
    const userId = req.session.user.id;
    const sql = `UPDATE users SET username = ? WHERE id = ?`;

    db.query(sql, [newUsername, userId], function(err) {
        if (err) {
            return console.error(err.message);
        }
        // مهم جدًا: تحديث الاسم في الـ session أيضًا
        req.session.user.username = newUsername;
        res.redirect('/profile');
    });
});

// مسار لتحديث الإيميل
app.post('/profile/update-email', checkAuth, (req, res) => {
    const newEmail = req.body.newEmail;
    const userId = req.session.user.id;
    const sql = `UPDATE users SET email = ? WHERE id = ?`;

    db.query(sql, [newEmail, userId], function(err) {
        if (err) {
            return console.error(err.message);
        }
        // مهم جدًا: تحديث الإيميل في الـ session أيضًا
        req.session.user.email = newEmail;
        res.redirect('/profile');
    });
});




app.post('/buy', checkAuth, uploadNone.none(), async (req, res) => {
  const {
    productId,
    playerId,
    optionId,
    checkoutChoice,
    accountEmail,
    accountPassword,
    idempotency_key: bodyIdemKey
  } = req.body;

  const sessionUser = req.session.user;

  if (!sessionUser?.id) {
    return res.status(401).json({
      success: false,
      message: 'Session expired. Please log in.'
    });
  }

  const idemKey = (bodyIdemKey || req.session.idemKey || '')
    .toString()
    .slice(0, 64)
    .trim();

  const q = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) =>
        err ? reject(err) : resolve(rows)
      )
    );

  // =========================================================
  // IDEMPOTENCY HELPERS
  // =========================================================
  async function storeIdempotencyResponse(conn, userId, key, payload) {
    if (!key) return;

    const json = JSON.stringify(payload);

    await conn.query(
      `
      INSERT INTO idempotency_keys
        (user_id, idem_key, response_json)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        response_json = VALUES(response_json)
      `,
      [userId, key, json]
    );
  }

  async function returnExistingIdempotentResponse(userId, key) {
    if (!key) return false;

    try {
      const [[row]] = await promisePool.query(
        `
        SELECT response_json
        FROM idempotency_keys
        WHERE user_id = ?
          AND idem_key = ?
        LIMIT 1
        `,
        [userId, key]
      );

      if (row?.response_json) {
        try {
          const payload = JSON.parse(row.response_json);
          return res.json(payload);
        } catch (_) {}
      }
    } catch (_) {}

    return false;
  }

  try {
    // =======================================================
    // IDEMPOTENCY CHECK
    // =======================================================
    const alreadyReturned =
      await returnExistingIdempotentResponse(
        sessionUser.id,
        idemKey
      );

    if (alreadyReturned) return;

    // =======================================================
    // PRODUCT ID
    // =======================================================
    const productIdNum = parseInt(productId, 10);

    if (
      !Number.isFinite(productIdNum) ||
      productIdNum <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    // =======================================================
    // FRESH USER
    // =======================================================
    // Important:
    // We get the user again from DB so level,
    // balance and manual discount are current.
    let freshUser = null;

    try {
      const [[u]] = await promisePool.query(
        `
        SELECT *
        FROM users
        WHERE id = ?
        LIMIT 1
        `,
        [sessionUser.id]
      );

      freshUser = u || sessionUser;

      if (u) {
        req.session.user = u;
      }
    } catch (_) {
      freshUser = sessionUser;
    }

    // =======================================================
    // PRODUCT
    // =======================================================
    const productRows = await q(
      `
      SELECT *
      FROM products
      WHERE id = ?
        AND active = 1
      LIMIT 1
      `,
      [productIdNum]
    );

    const product = productRows?.[0];

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // =======================================================
    // OUT OF STOCK FLAG
    // =======================================================
    if (
      Object.prototype.hasOwnProperty.call(
        product,
        'is_out_of_stock'
      )
    ) {
      const oos =
        Number(product.is_out_of_stock) === 1 ||
        product.is_out_of_stock === true;

      if (oos) {
        return res.status(403).json({
          success: false,
          message:
            'This product is currently out of stock.'
        });
      }
    }

    // =======================================================
    // DELIVERY MODE
    // =======================================================
    const deliveryMode =
      (product.delivery_mode || 'manual')
        .toString()
        .toLowerCase()
        .trim();

    const isStock =
      deliveryMode === 'stock';

    // =======================================================
    // CHECKOUT FLOW
    // =======================================================
    const checkoutFlowRaw =
      (product.checkout_flow || 'player_id')
        .toString()
        .toLowerCase()
        .trim();

    const safeCheckoutFlow =
      [
        'player_id',
        'account_choice',
        'no_details'
      ].includes(checkoutFlowRaw)
        ? checkoutFlowRaw
        : 'player_id';

    // =======================================================
    // PRODUCT OPTIONS
    // =======================================================
    // Important:
    // Dealer prices are fetched directly from DB.
    const optionRows = await q(
      `
      SELECT
        id,
        product_id,
        option_label,
        option_value,
        price,
        level_2_price,
        level_3_price,
        level_4_price,
        level_5_price,
        is_active
      FROM product_checkout_options
      WHERE product_id = ?
        AND is_active = 1
      ORDER BY sort_order ASC, id ASC
      `,
      [productIdNum]
    );

    const hasCheckoutOptions =
      Array.isArray(optionRows) &&
      optionRows.length > 0;

    let selectedOption = null;

    // basePrice here means:
    // Dealer-aware price BEFORE manual discount.
    let basePrice = 0;

    const orderDetailsParts = [];

    // =======================================================
    // OPTIONS PRICING
    // =======================================================
    if (hasCheckoutOptions) {
      const optionIdNum =
        parseInt(optionId, 10);

      if (
        !Number.isFinite(optionIdNum) ||
        optionIdNum <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Please choose an option before buying.'
        });
      }

      selectedOption =
        optionRows.find(
          x => Number(x.id) === optionIdNum
        );

      if (!selectedOption) {
        return res.status(400).json({
          success: false,
          message:
            'Invalid option selected.'
        });
      }

      // =====================================================
      // IMPORTANT SECURITY
      // =====================================================
      // We DO NOT trust any price from HTML/browser.
      //
      // Price comes from:
      // product + selected option + fresh user level.
      //
      // L1 = Retail
      // L2 = level_2_price
      // L3 = level_3_price
      // L4 = level_4_price
      // L5 = level_5_price
      //
      // Dealer OFF = Retail
      // Missing level price = Retail
      // =====================================================
      basePrice =
        getLocalOptionPriceForUser(
          selectedOption,
          product,
          freshUser
        );

      orderDetailsParts.push(
        `Option: ${selectedOption.option_label}${
          selectedOption.option_value
            ? ` (${selectedOption.option_value})`
            : ''
        }`
      );

    // =======================================================
    // FIXED PRODUCT PRICING
    // =======================================================
    } else {
      basePrice =
        getLocalProductPriceForUser(
          product,
          freshUser
        );
    }

    // =======================================================
    // CHECKOUT FLOW: PLAYER ID
    // =======================================================
    if (safeCheckoutFlow === 'player_id') {
      const pId =
        (
          playerId &&
          String(playerId).trim() !== ''
        )
          ? String(playerId).trim()
          : null;

      if (
        Number(product.requires_player_id) === 1 &&
        !pId
      ) {
        return res.status(400).json({
          success: false,
          message:
            `Please enter ${
              product.player_id_label ||
              'Player ID'
            }.`
        });
      }

      if (pId) {
        orderDetailsParts.push(
          `${
            product.player_id_label ||
            'Player ID'
          }: ${pId}`
        );
      }
    }

    // =======================================================
    // CHECKOUT FLOW: ACCOUNT CHOICE
    // =======================================================
    if (
      safeCheckoutFlow ===
      'account_choice'
    ) {
      const choice =
        (checkoutChoice || 'own_account')
          .toString()
          .toLowerCase()
          .trim();

      const safeChoice =
        [
          'own_account',
          'account_from_us'
        ].includes(choice)
          ? choice
          : 'own_account';

      if (safeChoice === 'own_account') {
        const email =
          (accountEmail || '')
            .toString()
            .trim();

        const password =
          (accountPassword || '')
            .toString()
            .trim();

        if (!email || !password) {
          return res.status(400).json({
            success: false,
            message:
              'Please enter account email and password.'
          });
        }

        orderDetailsParts.push(
          'Checkout Choice: Use my own account'
        );

        orderDetailsParts.push(
          `Account Email: ${email}`
        );

        orderDetailsParts.push(
          `Account Password: ${password}`
        );

      } else {
        orderDetailsParts.push(
          'Checkout Choice: Account from us'
        );
      }
    }

    // =======================================================
    // CHECKOUT FLOW: NO DETAILS
    // =======================================================
    if (
      safeCheckoutFlow ===
      'no_details'
    ) {
      orderDetailsParts.push(
        'Checkout: Buy now only — no customer details required.'
      );
    }

    if (!orderDetailsParts.length) {
      orderDetailsParts.push(
        `Checkout Flow: ${safeCheckoutFlow} — no customer details submitted.`
      );
    }

    // =======================================================
    // VALIDATE DEALER-AWARE BASE PRICE
    // =======================================================
    basePrice = Number(basePrice);

    if (
      !Number.isFinite(basePrice) ||
      basePrice <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Pricing error'
      });
    }

    // =======================================================
    // MANUAL USER DISCOUNT
    // =======================================================
    // IMPORTANT:
    //
    // We intentionally DO NOT use:
    //
    // getUserEffectiveDiscount()
    // applyUserDiscount()
    //
    // because those helpers contain the OLD automatic
    // Level percentage discount system.
    //
    // Dealer Level Price was already selected above.
    //
    // Here we apply ONLY:
    // users.discount_percent
    // =======================================================
    const manualDiscountPercentRaw =
      Number(
        freshUser?.discount_percent || 0
      );

    const effectiveDiscountPercent =
      Number.isFinite(
        manualDiscountPercentRaw
      )
        ? Math.min(
            Math.max(
              manualDiscountPercentRaw,
              0
            ),
            100
          )
        : 0;

    // =======================================================
    // FINAL PURCHASE PRICE
    // =======================================================
    const purchasePriceRaw =
      basePrice *
      (
        1 -
        (
          effectiveDiscountPercent /
          100
        )
      );

    const purchasePrice =
      Number(
        purchasePriceRaw.toFixed(2)
      );

    if (
      !Number.isFinite(purchasePrice) ||
      purchasePrice <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Pricing error'
      });
    }

    // =======================================================
    // TRANSACTION
    // =======================================================
    const now = new Date();

    const conn =
      await promisePool.getConnection();

    try {
      await conn.beginTransaction();

      // =====================================================
      // IDEMPOTENCY LOCK
      // =====================================================
      if (idemKey) {
        try {
          await conn.query(
            `
            INSERT INTO idempotency_keys
              (
                user_id,
                idem_key,
                response_json
              )
            VALUES (?, ?, NULL)
            `,
            [
              freshUser.id,
              idemKey
            ]
          );

        } catch (e) {
          const [[row]] =
            await conn.query(
              `
              SELECT response_json
              FROM idempotency_keys
              WHERE user_id = ?
                AND idem_key = ?
              LIMIT 1
              `,
              [
                freshUser.id,
                idemKey
              ]
            );

          if (row?.response_json) {
            try {
              const payload =
                JSON.parse(
                  row.response_json
                );

              await conn.commit();

              return res.json(
                payload
              );

            } catch (_) {}
          }

          await conn.rollback();

          return res.status(409).json({
            success: false,
            message:
              'Request already in progress. Please wait a moment and refresh.'
          });
        }
      }

      // =====================================================
      // STOCK
      // =====================================================
      let stockItem = null;

      if (isStock) {
        const [[item]] =
          await conn.query(
            `
            SELECT
              id,
              delivery_text
            FROM product_stock_items
            WHERE product_id = ?
              AND status = 'available'
            ORDER BY id ASC
            LIMIT 1
            FOR UPDATE
            `,
            [productIdNum]
          );

        stockItem =
          item || null;
      }

      const shouldAutoDeliver =
        isStock &&
        !!stockItem;

      if (
        isStock &&
        !stockItem
      ) {
        orderDetailsParts.push(
          'Auto-delivery: Out of stock — will be processed manually.'
        );
      }

      const orderDetails =
        orderDetailsParts.join(' | ');

      const initialStatus =
        shouldAutoDeliver
          ? 'Accepted'
          : 'Waiting';

      // =====================================================
      // DEDUCT USER BALANCE
      // =====================================================
      // purchasePrice is calculated server-side.
      const [updRes] =
        await conn.query(
          `
          UPDATE users
          SET balance = balance - ?
          WHERE id = ?
            AND balance >= ?
          `,
          [
            purchasePrice,
            freshUser.id,
            purchasePrice
          ]
        );

      if (!updRes?.affectedRows) {
        await conn.rollback();

        if (idemKey) {
          try {
            await promisePool.query(
              `
              DELETE FROM idempotency_keys
              WHERE user_id = ?
                AND idem_key = ?
                AND response_json IS NULL
              `,
              [
                freshUser.id,
                idemKey
              ]
            );
          } catch (_) {}
        }

        return res.status(400).json({
          success: false,
          message:
            'Insufficient balance.'
        });
      }

      // =====================================================
      // TRANSACTION HISTORY
      // =====================================================
      const transactionReason =
        hasCheckoutOptions
          ? `Purchase: ${product.name} - ${selectedOption.option_label}`
          : `Purchase: ${product.name}`;

      await conn.query(
        `
        INSERT INTO transactions
          (
            user_id,
            type,
            amount,
            reason
          )
        VALUES (?, 'debit', ?, ?)
        `,
        [
          freshUser.id,
          purchasePrice,
          transactionReason
        ]
      );

      // =====================================================
      // ORDER
      // =====================================================
      const adminReplyAuto =
        shouldAutoDeliver
          ? (
              stockItem.delivery_text ||
              ''
            )
          : null;

      const orderProductName =
        hasCheckoutOptions
          ? `${product.name} - ${selectedOption.option_label}`
          : product.name;

      const [orderResult] =
        await conn.query(
          `
          INSERT INTO orders
            (
              userId,
              productName,
              price,
              purchaseDate,
              order_details,
              status,
              admin_reply,
              product_id,
              source,
              fulfillment_mode
            )
          VALUES
            (
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              'sql',
              ?
            )
          `,
          [
            freshUser.id,
            orderProductName,
            purchasePrice,
            now,
            orderDetails,
            initialStatus,
            adminReplyAuto,
            productIdNum,
            isStock
              ? 'stock'
              : 'manual'
          ]
        );

      const orderId =
        orderResult.insertId;

      // =====================================================
      // AUTO DELIVERY STOCK
      // =====================================================
      if (shouldAutoDeliver) {
        await conn.query(
          `
          UPDATE product_stock_items
          SET
            status = 'sold',
            sold_at = NOW(),
            order_id = ?
          WHERE id = ?
          `,
          [
            orderId,
            stockItem.id
          ]
        );
      }

      // =====================================================
      // USER NOTIFICATION
      // =====================================================
      const notifMsg =
        shouldAutoDeliver
          ? `✅ تم تسليم طلبك (${orderProductName}) تلقائياً. ادخل على Order Details لرؤية البيانات.`
          : `✅ تم استلام طلبك (${orderProductName}) بنجاح. سيتم معالجته قريبًا.`;

      await conn.query(
        `
        INSERT INTO notifications
          (
            user_id,
            message,
            created_at,
            is_read
          )
        VALUES (?, ?, NOW(), 0)
        `,
        [
          freshUser.id,
          notifMsg
        ]
      );

      // =====================================================
      // SUCCESS RESPONSE
      // =====================================================
      const successPayload =
        shouldAutoDeliver
          ? {
              success: true,
              redirectUrl:
                `/order-details/${orderId}`
            }
          : {
              success: true,
              redirectUrl:
                '/processing'
            };

      await storeIdempotencyResponse(
        conn,
        freshUser.id,
        idemKey,
        successPayload
      );

      await conn.commit();

      // =====================================================
      // REFRESH SESSION USER
      // =====================================================
      try {
        const [[freshAfter]] =
          await promisePool.query(
            `
            SELECT *
            FROM users
            WHERE id = ?
            LIMIT 1
            `,
            [freshUser.id]
          );

        if (freshAfter) {
          req.session.user =
            freshAfter;
        }

      } catch (_) {}

      req.session.pendingOrderId =
        orderId;

      // =====================================================
      // TELEGRAM NOTIFICATIONS
      // =====================================================
      try {
        const [rows] =
          await promisePool.query(
            `
            SELECT
              telegram_chat_id,
              username
            FROM users
            WHERE id = ?
            `,
            [freshUser.id]
          );

        const chatId =
          rows[0]?.telegram_chat_id;

        const username =
          rows[0]?.username ||
          freshUser.username;

        // ===================================================
        // USER TELEGRAM
        // ===================================================
        if (chatId) {
          const userStatus =
            shouldAutoDeliver
              ? 'تم التسليم تلقائياً'
              : 'جاري المعالجة (Waiting)';

          const userMsg = `
📥 *طلبك تم تسجيله بنجاح*

🛍️ *المنتج:* ${orderProductName}
💰 *السعر:* ${purchasePrice}$
📉 *الخصم اليدوي:* ${effectiveDiscountPercent}%
📌 *الحالة:* ${userStatus}
🧾 *رقم الطلب:* ${orderId}
          `.trim();

          await sendTelegramMessage(
            chatId,
            userMsg,
            process.env.TELEGRAM_BOT_TOKEN,
            {
              parseMode: 'Markdown',
              timeoutMs: 15000
            }
          );
        }

        // ===================================================
        // ADMIN TELEGRAM
        // ===================================================
        const adminChatId =
          process.env.ADMIN_TELEGRAM_CHAT_ID ||
          '2096387191';

        const adminStatus =
          shouldAutoDeliver
            ? '✅ Delivered automatically (stock)'
            : (
                isStock
                  ? '⏳ Pending manual (no stock)'
                  : '⏳ Pending manual'
              );

        const adminMsg = `
🆕 <b>طلب جديد!</b>

👤 <b>الزبون:</b> ${username}
🛍️ <b>المنتج:</b> ${orderProductName}
💰 <b>السعر:</b> ${purchasePrice}$
📉 <b>الخصم اليدوي:</b> ${effectiveDiscountPercent}%
📋 <b>التفاصيل:</b> ${orderDetails || 'لا يوجد'}
📌 <b>الحالة:</b> ${adminStatus}
🧾 <b>Order ID:</b> ${orderId}
🕒 <b>الوقت:</b> ${now.toLocaleString()}
        `.trim();

        await sendTelegramMessage(
          adminChatId,
          adminMsg,
          process.env.TELEGRAM_BOT_TOKEN,
          {
            parseMode: 'HTML',
            timeoutMs: 15000
          }
        );

      } catch (_) {}

      // =====================================================
      // DONE
      // =====================================================
      return res.json(
        successPayload
      );

    } catch (e) {
      try {
        await conn.rollback();
      } catch (_) {}

      console.error(
        '❌ /buy transaction error:',
        e?.message || e
      );

      return res.status(500).json({
        success: false,
        message:
          'Transaction failed'
      });

    } finally {
      conn.release();
    }

  } catch (err) {
    console.error(
      '❌ /buy error:',
      err?.message || err
    );

    return res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// =============================================
//                  ADMIN ROUTES
// =============================================


app.get('/admin', checkAdmin, (req, res) => {
    const usersSql = `SELECT * FROM users`;
    const statsSql = `SELECT 
                        (SELECT COUNT(*) FROM users) as userCount, 
                        (SELECT COUNT(*) FROM orders) as orderCount,
                        (SELECT SUM(price) FROM orders WHERE status = 'Accepted') as totalRevenue
                      `;

    // 1. جلب قائمة المستخدمين
    db.query(usersSql, (err, users) => {
        if (err) throw err;

        // 2. جلب الإحصائيات
        db.query(statsSql, (err, results) => {
            if (err) throw err;
            
            const stats = results[0]; // النتيجة تأتي كمصفوفة
            
            // 3. عرض الصفحة مع كل البيانات
            res.render('admin', { 
                user: req.session.user,
                users: users,
                stats: stats 
            });
        });
    });
});


app.get('/admin/products', checkAdmin, (req, res) => {
  const sql = `
    SELECT
      p.*,
      (
        SELECT COUNT(*)
        FROM product_stock_items psi
        WHERE psi.product_id = p.id
          AND psi.status = 'available'
      ) AS stock_count
    FROM products p
    ORDER BY p.main_category, p.sub_category, p.sort_order ASC, p.id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("❌ Error fetching products:", err.message || err);
      return res.status(500).send("Server error");
    }

    // ضمان قيم افتراضية حتى لو في منتجات قديمة
    const normalized = (products || []).map(p => {
      const delivery_mode = (p.delivery_mode || 'manual').toString().toLowerCase();
      return {
        ...p,
        delivery_mode,
        stock_count: (p.stock_count !== null && p.stock_count !== undefined)
          ? Number(p.stock_count)
          : null
      };
    });

    res.render('admin-products', { user: req.session.user, products: normalized });
  });
});


app.post('/admin/products/reorder', checkAdmin, async (req, res) => {
  const { productId, direction } = req.body; // up | down

  if (!productId || !['up', 'down'].includes(direction)) {
    return res.status(400).json({ success: false, message: 'Invalid request' });
  }

  const conn = await promisePool.getConnection();
  try {
    await conn.beginTransaction();

    const [[p]] = await conn.query(
      `SELECT id, main_category, sub_category, sort_order
       FROM products
       WHERE id = ?
       LIMIT 1`,
      [productId]
    );

    if (!p) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const cmp = direction === 'up' ? '<' : '>';
    const ord = direction === 'up' ? 'DESC' : 'ASC';

    const [[neighbor]] = await conn.query(
      `SELECT id, sort_order
       FROM products
       WHERE main_category = ? AND sub_category = ?
         AND (
           sort_order ${cmp} ?
           OR (sort_order = ? AND id ${cmp} ?)
         )
       ORDER BY sort_order ${ord}, id ${ord}
       LIMIT 1`,
      [p.main_category, p.sub_category, p.sort_order, p.sort_order, p.id]
    );

    if (!neighbor) {
      await conn.rollback();
      return res.json({ success: true, message: 'Already at edge' });
    }

    await conn.query(`UPDATE products SET sort_order = ? WHERE id = ?`, [neighbor.sort_order, p.id]);
    await conn.query(`UPDATE products SET sort_order = ? WHERE id = ?`, [p.sort_order, neighbor.id]);

    await conn.commit();
    return res.json({ success: true });
  } catch (err) {
    try { await conn.rollback(); } catch (_) {}
    console.error('❌ reorder error:', err.message || err);
    return res.status(500).json({ success: false, message: 'Server error' });
  } finally {
    conn.release();
  }
});




app.post('/admin/products/update/:id', checkAdmin, (req, res) => {
  const productId = req.params.id;

  const { name, price, main_category, sub_category, image } = req.body;
  const is_out_of_stock = req.body.is_out_of_stock ? 1 : 0;
  const sort_order = Number(req.body.sort_order || 0);

  const sql = `
    UPDATE products
    SET name = ?,
        price = ?,
        main_category = ?,
        sub_category = ?,
        image = ?,
        is_out_of_stock = ?,
        sort_order = ?
    WHERE id = ?
  `;

  db.query(
    sql,
    [name, price, main_category, sub_category, image, is_out_of_stock, sort_order, productId],
    (err) => {
      if (err) {
        console.error("❌ Error updating product:", err.message || err);
        return res.status(500).send("Error updating product.");
      }
      res.redirect('/admin/products');
    }
  );
});




app.get('/admin/new-orders-count', async (req, res) => {
  const sql = "SELECT COUNT(*) AS count FROM orders WHERE is_new = 1";
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ error: 'DB error' });
    res.json({ count: results[0].count });
  });
});




app.post('/admin/users/add', checkAdmin, async (req, res) => {
  const { username, email, password, phone, role } = req.body;
  const hash = await bcrypt.hash(password, 10);

  const sql = `INSERT INTO users (username, email, password, phone, role) VALUES (?, ?, ?, ?, ?)`;
  db.query(sql, [username, email, hash, phone, role], err => {
    if (err) return res.status(500).send("Error creating user.");
    res.redirect('/admin/users');
  });
});


app.get('/admin/users', checkAdmin, async (req, res) => {
  const sql = "SELECT * FROM users ORDER BY createdAt DESC";
  db.query(sql, [], (err, users) => {
    if (err) {
      console.error("❌ DB Error:", err.message); // أضف هذا السطر
      return res.status(500).send("Error loading users.");
    }
    res.render('admin-users', {
      user: req.session.user,  // ← هذا يجب أن يكون موجود
      users
    });
  });
});
// يعرض نموذج إضافة مستخدم
app.get('/admin/users/add', checkAdmin, (req, res) => {
  res.render('admin-add-user', { user: req.session.user });
});



app.get('/admin/users/edit/:id', checkAdmin, (req, res) => {
  const sql = "SELECT * FROM users WHERE id = ?";
  db.query(sql, [req.params.id], (err, results) => {
    if (err || results.length === 0) return res.status(404).send("User not found.");
    res.render('admin-edit-user', {
      user: req.session.user,
      editUser: results[0]
    });
  });
});

app.post('/admin/users/edit/:id', checkAdmin, async (req, res) => {
  try {
    const {
      username,
      email,
      phone,
      role,
      level,
      level_mode,
      discount_percent,
      total_spent
    } = req.body;

    const userId = parseInt(req.params.id, 10);




    // ================================
    // Validate Level Mode
    // ================================
    const levelMode =
      level_mode === 'manual'
        ? 'manual'
        : 'auto';

    // ================================
    // Validate Discount
    // ================================
    let disc = parseFloat(discount_percent || 0);

    if (!Number.isFinite(disc)) {
      disc = 0;
    }

    disc = Math.min(Math.max(disc, 0), 100);

    // ================================
    // Validate Total Spent
    // ================================
    let spent = parseFloat(total_spent || 0);

    if (!Number.isFinite(spent) || spent < 0) {
      spent = 0;
    }

    // ================================
    // Calculate / Validate Level
    // ================================
    let finalLevel;

    if (levelMode === 'manual') {

      // Manual dealer level
      finalLevel = parseInt(level || 1, 10);

      if (
        !Number.isFinite(finalLevel) ||
        finalLevel < 1 ||
        finalLevel > 5
      ) {
        finalLevel = 1;
      }

    } else {

      // Automatic level based on Total Spent
      finalLevel = 1;

      if (spent >= 10000) {
        finalLevel = 5;
      } else if (spent >= 5000) {
        finalLevel = 4;
      } else if (spent >= 1500) {
        finalLevel = 3;
      } else if (spent >= 500) {
        finalLevel = 2;
      }

    }


    // ================================
// RESELLER API ACCESS
// ================================
const apiEnabled =
  req.body.api_enabled === '1' ? 1 : 0;

   // ================================
// Update User
// ================================
const sql = `
  UPDATE users
  SET username = ?,
      email = ?,
      phone = ?,
      role = ?,
      level = ?,
      level_mode = ?,
      discount_percent = ?,
      total_spent = ?,
      api_enabled = ?
  WHERE id = ?
`;

await promisePool.query(sql, [
  username,
  email || null,
  phone || null,
  role,
  finalLevel,
  levelMode,
  disc,
  spent,
  apiEnabled,
  userId
]);

return res.redirect('/admin/users');
  } catch (err) {
    console.error(
      "❌ Error updating user:",
      err.message
    );

    return res
      .status(500)
      .send("❌ Error updating user.");
  }
});


app.post('/admin/users/delete/:id', checkAdmin, (req, res) => {
  const userId = req.params.id;
  const sql = "DELETE FROM users WHERE id = ?";
  db.query(sql, [userId], (err, result) => {
    if (err) {
      console.error("❌ Error deleting user:", err.message);
      return res.status(500).send("Failed to delete user.");
    }
    res.redirect('/admin/users');
  });
});


// ==========================================
// ADMIN PASSWORD RESET - SECURITY
// ==========================================

const adminPasswordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,

  standardHeaders: 'draft-8',
  legacyHeaders: false,

  skipSuccessfulRequests: true,

  keyGenerator: (req) =>
    `admin-password-reset:${req.session.user.id}`,

  message: 'Too many failed attempts. Try again in 15 minutes.'
});


// ==========================================
// GET - Reset Password Page
// ==========================================

app.get(
  '/admin/users/reset-password/:id',
  checkAdmin,
  async (req, res) => {

    res.set('Cache-Control', 'no-store');

    const userId = Number(req.params.id);
    const adminId = Number(req.session.user.id);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).send('Invalid user ID.');
    }

    try {

      // Verify current administrator privileges.
      const [[admin]] = await promisePool.query(
        `SELECT id, role
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [adminId]
      );

      if (!admin || admin.role !== 'admin') {
        return res.status(403).send('Access denied.');
      }

      const [[targetUser]] = await promisePool.query(
        `SELECT id, username, role
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [userId]
      );

      if (!targetUser) {
        return res.status(404).send('User not found.');
      }

      // Prevent resetting another administrator.
      if (
        targetUser.role === 'admin' &&
        Number(targetUser.id) !== adminId
      ) {
        return res.status(403).send(
          'You cannot reset another administrator password.'
        );
      }

      // Generate a security token.
      if (!req.session.adminPasswordResetCsrf) {
        req.session.adminPasswordResetCsrf =
          crypto.randomBytes(32).toString('hex');
      }

      return res.render('admin-reset-password', {
        user: req.session.user,
        targetUser,
        csrfToken: req.session.adminPasswordResetCsrf
      });

    } catch (error) {

      console.error(
        'Admin password reset page failed:',
        error.code || 'UNKNOWN_ERROR'
      );

      return res.status(500).send(
        'Unable to load password reset page.'
      );
    }
  }
);


// ==========================================
// POST - Secure Password Reset
// ==========================================

app.post(
  '/admin/users/reset-password/:id',
  checkAdmin,
  adminPasswordResetLimiter,
  async (req, res) => {

    res.set('Cache-Control', 'no-store');

    const userId = Number(req.params.id);
    const adminId = Number(req.session.user.id);

    const {
      newPassword,
      confirmPassword,
      adminPassword,
      _csrf
    } = req.body || {};

    // ==========================================
    // 1. Validate User ID
    // ==========================================

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).send('Invalid user ID.');
    }

    // ==========================================
    // 2. Validate CSRF Token
    // ==========================================

    const expectedToken =
      req.session.adminPasswordResetCsrf;

    if (
      typeof expectedToken !== 'string' ||
      typeof _csrf !== 'string' ||
      !/^[a-f0-9]{64}$/.test(expectedToken) ||
      !/^[a-f0-9]{64}$/.test(_csrf)
    ) {
      return res.status(403).send(
        'Invalid security token. Refresh the page.'
      );
    }

    const validToken = crypto.timingSafeEqual(
      Buffer.from(expectedToken, 'hex'),
      Buffer.from(_csrf, 'hex')
    );

    if (!validToken) {
      return res.status(403).send(
        'Invalid security token. Refresh the page.'
      );
    }

    // ==========================================
    // 3. Validate Passwords
    // ==========================================

    if (
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string' ||
      typeof adminPassword !== 'string'
    ) {
      return res.status(400).send(
        'Invalid password information.'
      );
    }

    if (
      newPassword.length < 8 ||
      Buffer.byteLength(newPassword, 'utf8') > 72 ||
      !/[A-Z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      return res.status(400).send(
        'Password must contain at least 8 characters, ' +
        'one uppercase letter and one number, ' +
        'with a maximum of 72 bytes.'
      );
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).send(
        'New passwords do not match.'
      );
    }

    if (
      adminPassword.length === 0 ||
      adminPassword.length > 128
    ) {
      return res.status(400).send(
        'Invalid administrator password.'
      );
    }

    try {

      // ==========================================
      // 4. Verify Administrator
      // ==========================================

      const [[admin]] = await promisePool.query(
        `SELECT id, role, password
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [adminId]
      );

      if (!admin || admin.role !== 'admin') {
        return res.status(403).send('Access denied.');
      }

      // Re-authenticate the administrator.
      const validAdminPassword = await bcrypt.compare(
        adminPassword,
        admin.password
      );

      if (!validAdminPassword) {

        console.warn(
          `Admin password reset denied: admin #${adminId}`
        );

        return res.status(403).send(
          'Incorrect administrator password.'
        );
      }

      // ==========================================
      // 5. Verify Target Account
      // ==========================================

      const [[targetUser]] = await promisePool.query(
        `SELECT id, role
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [userId]
      );

      if (!targetUser) {
        return res.status(404).send('User not found.');
      }

      if (
        targetUser.role === 'admin' &&
        Number(targetUser.id) !== adminId
      ) {
        return res.status(403).send(
          'Cannot reset another administrator password.'
        );
      }

      // ==========================================
      // 6. Hash and Update Password
      // ==========================================

      const hashedPassword = await bcrypt.hash(
        newPassword,
        12
      );

      const [result] = await promisePool.query(
        `UPDATE users AS target
         JOIN users AS actor
           ON actor.id = ?
          AND actor.role = 'admin'
          AND BINARY actor.password = BINARY ?
         SET target.password = ?
         WHERE target.id = ?
           AND (
             target.id = actor.id
             OR COALESCE(target.role, '') <> 'admin'
           )`,
        [
          adminId,
          admin.password,
          hashedPassword,
          userId
        ]
      );

      if (result.affectedRows !== 1) {
        return res.status(409).send(
          'Password reset could not be completed.'
        );
      }

      // ==========================================
      // 7. Security Logging
      // ==========================================

      console.log(JSON.stringify({
        event: 'ADMIN_PASSWORD_RESET',
        adminId,
        targetUserId: userId,
        timestamp: new Date().toISOString()
      }));

      // Rotate CSRF token after successful operation.
      req.session.adminPasswordResetCsrf =
        crypto.randomBytes(32).toString('hex');

      // If the administrator changed their own password,
      // destroy the current session.
      if (userId === adminId) {

        return req.session.destroy((error) => {

          if (error) {
            console.error(
              'Session destruction failed.'
            );

            return res.status(500).send(
              'Password changed. Please log out immediately.'
            );
          }

          return res.redirect(303, '/login');
        });
      }

      return res.redirect(303, '/admin/users');

    } catch (error) {

      console.error(
        'Admin password reset failed:',
        error.code || 'UNKNOWN_ERROR'
      );

      return res.status(500).send(
        'Failed to reset password.'
      );
    }
  }
);








app.get('/admin/products/new', checkAdmin, async (req, res) => {
  try {
    const [sqlSubcategories] = await promisePool.query(`
      SELECT
        id,
        name,
        slug,
        main_category,
        image,
        sort_order,
        active
      FROM sql_subcategories
      WHERE active = 1
      ORDER BY main_category ASC, sort_order ASC, name ASC
    `);

    res.render('admin-add-product', {
      user: req.session.user,
      sqlSubcategories
    });

  } catch (err) {
    console.error('❌ Error loading Add Product page:', err);
    return res.status(500).send('Server error');
  }
});

app.post('/admin/products', checkAdmin, async (req, res) => {
  const {
    name,
    price,
    image,
    main_category,
    sub_category,
    sub_category_image,
    player_id_label,
    notes,
    description,
    delivery_mode,
    pricing_mode,
    checkout_flow,

    // Dealer Pricing - Fixed Products
    level_2_price,
    level_3_price,
    level_4_price,
    level_5_price
  } = req.body;

  // =========================================================
  // CHECKOUT FLOW
  // =========================================================
  const cf = (checkout_flow || 'player_id')
    .toString()
    .toLowerCase()
    .trim();

  const safeCheckoutFlow =
    ['player_id', 'account_choice', 'no_details'].includes(cf)
      ? cf
      : 'player_id';

  const requires_player_id =
    safeCheckoutFlow === 'player_id' &&
    (
      req.body.requires_player_id === '1' ||
      req.body.requires_player_id === 'on'
    )
      ? 1
      : 0;

  // =========================================================
  // PRODUCT FLAGS
  // =========================================================
  const is_out_of_stock =
    (
      req.body.is_out_of_stock === '1' ||
      req.body.is_out_of_stock === 'on'
    )
      ? 1
      : 0;

  const active = (req.body.active === '0') ? 0 : 1;

  const sort_order = Number(req.body.sort_order || 0);

  // =========================================================
  // DELIVERY MODE
  // =========================================================
  const dm = (delivery_mode || 'manual')
    .toString()
    .toLowerCase()
    .trim();

  const safeDeliveryMode =
    (dm === 'stock' || dm === 'manual')
      ? dm
      : 'manual';

  // =========================================================
  // PRICING MODE
  // =========================================================
  const pm = (pricing_mode || 'fixed')
    .toString()
    .toLowerCase()
    .trim();

  const safePricingMode =
    (pm === 'options' || pm === 'fixed')
      ? pm
      : 'fixed';

  // =========================================================
  // REQUIRED FIELDS
  // =========================================================
  if (!name || !main_category || !sub_category) {
    return res.status(400).send("Missing required fields");
  }

  const cleanName = name.trim();
  const cleanMainCat = main_category.trim();
  const cleanSubCat = sub_category.trim();

  const cleanImage =
    image?.trim()
      ? image.trim()
      : null;

  const cleanSubImage =
    sub_category_image?.trim()
      ? sub_category_image.trim()
      : null;

  const cleanPlayerLabel =
    safeCheckoutFlow === 'player_id' && player_id_label?.trim()
      ? player_id_label.trim()
      : null;

  const cleanNotes =
    notes?.trim()
      ? notes.trim()
      : null;

  const cleanDescription =
    description?.trim()
      ? description.trim()
      : null;

  // =========================================================
  // DEALER PRICING
  // =========================================================
  // Applies to local SQL products in both Fixed and Options.
  const dealerPricingEnabled =
    (
      req.body.dealer_pricing_enabled === '1' ||
      req.body.dealer_pricing_enabled === 'on'
    )
      ? 1
      : 0;

  // Empty => NULL
  // Valid number >= 0 => number
  // Invalid => NaN
  const parseOptionalDealerPrice = (value) => {
    if (
      value === undefined ||
      value === null ||
      String(value).trim() === ''
    ) {
      return null;
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) {
      return NaN;
    }

    return parsed;
  };

  // =========================================================
  // FIXED DEALER PRICES
  // =========================================================
  let cleanLevel2Price = null;
  let cleanLevel3Price = null;
  let cleanLevel4Price = null;
  let cleanLevel5Price = null;

  // Fixed product stores dealer prices on products table.
  if (
    dealerPricingEnabled === 1 &&
    safePricingMode === 'fixed'
  ) {
    cleanLevel2Price =
      parseOptionalDealerPrice(level_2_price);

    cleanLevel3Price =
      parseOptionalDealerPrice(level_3_price);

    cleanLevel4Price =
      parseOptionalDealerPrice(level_4_price);

    cleanLevel5Price =
      parseOptionalDealerPrice(level_5_price);

    const dealerPrices = [
      cleanLevel2Price,
      cleanLevel3Price,
      cleanLevel4Price,
      cleanLevel5Price
    ];

    if (
      dealerPrices.some(
        value => Number.isNaN(value)
      )
    ) {
      return res
        .status(400)
        .send("One or more dealer prices are invalid");
    }
  }

  // =========================================================
  // BASE PRICE / OPTIONS
  // =========================================================
  let cleanPrice = 0;
  let normalizedOptions = [];

  try {

    // =======================================================
    // FIXED PRODUCT
    // =======================================================
    if (safePricingMode === 'fixed') {

      cleanPrice = Number(price);

      if (
        !Number.isFinite(cleanPrice) ||
        cleanPrice < 0
      ) {
        return res
          .status(400)
          .send("Invalid price");
      }

    // =======================================================
    // OPTIONS PRODUCT
    // =======================================================
    } else {

      const rawOptions =
        req.body.options || {};

      const optionList =
        Array.isArray(rawOptions)
          ? rawOptions
          : Object.values(rawOptions);

      normalizedOptions = optionList
        .map(opt => ({
          option_label:
            opt?.option_label
              ?.toString()
              .trim() || '',

          option_value:
            opt?.option_value
              ?.toString()
              .trim() || '',

          price:
            Number(opt?.price),

          // Dealer prices for this specific option
          level_2_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(
                  opt?.level_2_price
                )
              : null,

          level_3_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(
                  opt?.level_3_price
                )
              : null,

          level_4_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(
                  opt?.level_4_price
                )
              : null,

          level_5_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(
                  opt?.level_5_price
                )
              : null,

          sort_order:
            Number(opt?.sort_order || 0),

          is_active:
            (
              String(
                opt?.is_active || '0'
              ) === '1'
            )
              ? 1
              : 0
        }))
        .filter(
          opt => opt.option_label !== ''
        );

      // Must have at least one option
      if (!normalizedOptions.length) {
        return res
          .status(400)
          .send(
            "At least one option is required"
          );
      }

      // Validate retail prices
      const invalidOption =
        normalizedOptions.find(
          opt =>
            !Number.isFinite(opt.price) ||
            opt.price < 0
        );

      if (invalidOption) {
        return res
          .status(400)
          .send(
            "One or more option prices are invalid"
          );
      }

      // Validate Dealer prices
      const invalidDealerOption =
        normalizedOptions.find(opt =>
          [
            opt.level_2_price,
            opt.level_3_price,
            opt.level_4_price,
            opt.level_5_price
          ].some(
            value => Number.isNaN(value)
          )
        );

      if (invalidDealerOption) {
        return res
          .status(400)
          .send(
            "One or more option dealer prices are invalid"
          );
      }

      // products.price still keeps a base/fallback price
      const firstActive =
        normalizedOptions.find(
          opt => opt.is_active === 1
        );

      const fallbackOption =
        firstActive ||
        normalizedOptions[0];

      cleanPrice =
        Number(
          fallbackOption?.price || 0
        );

      if (
        !Number.isFinite(cleanPrice) ||
        cleanPrice < 0
      ) {
        return res
          .status(400)
          .send("Invalid option price");
      }
    }

    // =========================================================
    // DATABASE TRANSACTION
    // =========================================================
    const conn =
      await promisePool.getConnection();

    try {

      await conn.beginTransaction();

      // =======================================================
      // INSERT PRODUCT
      // =======================================================
      const sql = `
        INSERT INTO products
        (
          name,
          price,
          dealer_pricing_enabled,
          level_2_price,
          level_3_price,
          level_4_price,
          level_5_price,
          image,
          main_category,
          sub_category,
          sub_category_image,
          requires_player_id,
          player_id_label,
          notes,
          description,
          is_out_of_stock,
          active,
          sort_order,
          delivery_mode,
          pricing_mode,
          checkout_flow
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?
        )
      `;

      const params = [
        cleanName,
        cleanPrice,

        // Dealer Pricing
        dealerPricingEnabled,
        cleanLevel2Price,
        cleanLevel3Price,
        cleanLevel4Price,
        cleanLevel5Price,

        cleanImage,
        cleanMainCat,
        cleanSubCat,
        cleanSubImage,
        requires_player_id,
        cleanPlayerLabel,
        cleanNotes,
        cleanDescription,
        is_out_of_stock,
        active,
        sort_order,
        safeDeliveryMode,
        safePricingMode,
        safeCheckoutFlow
      ];

      const [result] =
        await conn.query(
          sql,
          params
        );

      const productId =
        result.insertId;

      // =======================================================
      // INSERT OPTIONS
      // =======================================================
      if (
        safePricingMode === 'options' &&
        normalizedOptions.length
      ) {

        for (
          const opt of normalizedOptions
        ) {

          await conn.query(
            `
            INSERT INTO product_checkout_options
            (
              product_id,
              option_label,
              option_value,
              price,
              level_2_price,
              level_3_price,
              level_4_price,
              level_5_price,
              sort_order,
              is_active
            )
            VALUES (
              ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?
            )
            `,
            [
              productId,
              opt.option_label,
              opt.option_value || null,

              // Retail
              opt.price,

              // Dealer
              opt.level_2_price,
              opt.level_3_price,
              opt.level_4_price,
              opt.level_5_price,

              opt.sort_order,
              opt.is_active
            ]
          );
        }
      }

      // =======================================================
      // COMMIT
      // =======================================================
      await conn.commit();

      // Stock product
      if (
        safeDeliveryMode === 'stock'
      ) {
        return res.redirect(
          `/admin/products/${productId}/stock`
        );
      }

      return res.redirect(
        '/admin/products'
      );

    } catch (err) {

      await conn.rollback();

      console.error(
        "❌ DATABASE INSERT ERROR:",
        err?.message || err
      );

      return res
        .status(500)
        .send("Error adding product");

    } finally {

      conn.release();

    }

  } catch (err) {

    console.error(
      "❌ POST /admin/products error:",
      err?.message || err
    );

    return res
      .status(500)
      .send("Server error");
  }
});

app.get('/admin/sql-subcategories', checkAdmin, async (req, res) => {
  try {
    const [subcategories] = await promisePool.query(`
      SELECT *
      FROM sql_subcategories
      ORDER BY main_category ASC, sort_order ASC, id ASC
    `);

    res.render('admin-sql-subcategories', {
      user: req.session.user,
      subcategories
    });

  } catch (err) {
    console.error('❌ Error loading SQL sub-categories:', err);
    return res.status(500).send('Server error');
  }
});


// Add new SQL sub-category
app.post('/admin/sql-subcategories', checkAdmin, async (req, res) => {
  try {
    const {
      name,
      main_category,
      image,
      sort_order
    } = req.body;

    if (!name || !main_category) {
      return res.status(400).send('Name and Main Category are required');
    }

    const cleanName = name.trim();
    const cleanMainCategory = main_category.trim();

    // Generate URL-safe slug
    const slug = cleanName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!slug) {
      return res.status(400).send('Invalid sub-category name');
    }

    const cleanImage =
      image && image.trim()
        ? image.trim()
        : null;

    const cleanSortOrder =
      Number.isFinite(Number(sort_order))
        ? Number(sort_order)
        : 0;

    const active =
      req.body.active === '1' ||
      req.body.active === 'on'
        ? 1
        : 0;

    await promisePool.query(
      `
        INSERT INTO sql_subcategories
          (name, slug, main_category, image, sort_order, active)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [
        cleanName,
        slug,
        cleanMainCategory,
        cleanImage,
        cleanSortOrder,
        active
      ]
    );

    return res.redirect('/admin/sql-subcategories');

  } catch (err) {
    // Duplicate slug
    if (err?.code === 'ER_DUP_ENTRY') {
      return res
        .status(400)
        .send('A sub-category with this slug already exists');
    }

    console.error('❌ Error adding SQL sub-category:', err);
    return res.status(500).send('Server error');
  }
});

app.post('/admin/update-balance', checkAdmin, async (req, res) => {

  const { userId: rawUserId, amount, operation } = req.body;

  const userId = Number(rawUserId);
  const amountText = typeof amount === 'string'
    || typeof amount === 'number'
      ? String(amount).trim()
      : '';

  const parsedAmount = Number(amountText);

  // ==========================================
  // 1. Validate request
  // ==========================================

  if (
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !/^\d+(\.\d{1,2})?$/.test(amountText) ||
    !Number.isFinite(parsedAmount) ||
    parsedAmount <= 0 ||
    !Number.isSafeInteger(Math.round(parsedAmount * 100)) ||
    !['add', 'deduct'].includes(operation)
  ) {
    return res.status(400).send('Invalid input.');
  }

  const amountValue = parsedAmount.toFixed(2);

  let conn = null;
  let transactionStarted = false;

  let telegramChatId = null;
  let updatedBalance = 0;
  let message = '';

  try {

    conn = await promisePool.getConnection();

    await conn.beginTransaction();

    transactionStarted = true;

    // ==========================================
    // 2. Lock customer balance
    // ==========================================

    const [[customer]] = await conn.query(
      `SELECT id, balance, telegram_chat_id
       FROM users
       WHERE id = ?
       FOR UPDATE`,
      [userId]
    );

    if (!customer) {

      await conn.rollback();
      transactionStarted = false;

      return res.status(404).send('User not found.');
    }

    const currentBalance = Number(customer.balance || 0);

    if (!Number.isFinite(currentBalance)) {
      throw new Error('Invalid customer balance.');
    }

    telegramChatId = customer.telegram_chat_id;

    // ==========================================
    // 3. Validate deduction
    // ==========================================

    if (
      operation === 'deduct' &&
      parsedAmount > currentBalance
    ) {

      await conn.rollback();
      transactionStarted = false;

      return res.status(400).send(
        'Insufficient balance for deduction.'
      );
    }

    // ==========================================
    // 4. Update balance
    // ==========================================

    if (operation === 'add') {

      await conn.query(
        `UPDATE users
         SET balance = COALESCE(balance, 0) + ?
         WHERE id = ?`,
        [amountValue, userId]
      );

      message =
        `✅ Your balance has been charged with an amount of ` +
        `${amountValue}$ successfully.`;

    } else {

      await conn.query(
        `UPDATE users
         SET balance = COALESCE(balance, 0) - ?
         WHERE id = ?`,
        [amountValue, userId]
      );

      message =
        `⚠️ An amount of ${amountValue}$ ` +
        `has been deducted from your balance.`;
    }

    // Read actual updated balance.

    const [[freshUser]] = await conn.query(
      `SELECT balance
       FROM users
       WHERE id = ?`,
      [userId]
    );

    updatedBalance = Number(freshUser.balance);

    if (!Number.isFinite(updatedBalance)) {
      throw new Error('Invalid updated balance.');
    }

    await conn.commit();

    transactionStarted = false;

  } catch (error) {

    if (conn && transactionStarted) {

      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error(
          'Balance rollback failed:',
          rollbackError.message
        );
      }
    }

    console.error(
      'Admin balance update failed:',
      error.message
    );

    return res.status(500).send(
      'Unable to confirm balance update. Check current balance.'
    );

  } finally {

    if (conn) {
      conn.release();
    }
  }

  // ==========================================
  // 5. Website notification
  // ==========================================

  try {

    await promisePool.query(
      `INSERT INTO notifications
       (user_id, message)
       VALUES (?, ?)`,
      [userId, message]
    );

  } catch (error) {

    console.error(
      'Balance notification failed:',
      error.message
    );
  }

  // ==========================================
  // 6. Telegram notification - ADD only
  // ==========================================

  if (
    operation === 'add' &&
    telegramChatId &&
    process.env.TELEGRAM_BOT_TOKEN
  ) {

    const telegramMessage =
`<b>💳 تم شحن رصيدك بنجاح!</b>

━━━━━━━━━━━━━━━

💰 <b>المبلغ المضاف:</b> $${amountValue}

💵 <b>رصيدك بعد الشحن:</b> $${updatedBalance.toFixed(2)}

✅ <b>الحالة:</b> مكتمل

━━━━━━━━━━━━━━━

💙 شكراً لاستخدامك AK Cell
🌐 https://akcell.store`;

    Promise.resolve()
      .then(() => sendTelegramMessage(
        telegramChatId,
        telegramMessage,
        process.env.TELEGRAM_BOT_TOKEN,
        {
          parseMode: 'HTML',
          timeoutMs: 10000
        }
      ))
      .then(result => {

        if (result === false) {
          console.warn(
            `Telegram balance notification failed for user #${userId}`
          );
        }

      })
      .catch(error => {

        console.error(
          'Telegram balance notification failed:',
          error.message
        );
      });
  }

  return res.redirect('/admin');
});


app.get('/admin/products/edit/:id', checkAdmin, async (req, res) => {
  const productId = Number(req.params.id);

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).send('Invalid product ID.');
  }

  try {
    // Get product
    const [products] = await promisePool.query(
      `SELECT * FROM products WHERE id = ? LIMIT 1`,
      [productId]
    );

    if (!products || products.length === 0) {
      return res.status(404).send('❌ Product not found.');
    }

    const product = products[0];

    // Get checkout options
    const [options] = await promisePool.query(
      `
      SELECT
        id,
        product_id,
        option_label,
        option_value,
        price,
        level_2_price,
        level_3_price,
        level_4_price,
        level_5_price,
        sort_order,
        is_active
      FROM product_checkout_options
      WHERE product_id = ?
      ORDER BY sort_order ASC, id ASC
      `,
      [productId]
    );

    return res.render('admin-edit-product', {
      user: req.session.user,
      product,
      options: options || []
    });

  } catch (err) {
    console.error(
      '❌ GET /admin/products/edit/:id error:',
      err?.message || err
    );

    return res.status(500).send('Server error.');
  }
});



app.post('/admin/products/edit/:id', checkAdmin, async (req, res) => {
  const productId = Number(req.params.id);

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).send('Invalid product ID.');
  }

  const {
    name,
    price,
    image,
    main_category,
    sub_category,
    sub_category_image,
    player_id_label,
    notes,
    description,
    delivery_mode,
    pricing_mode,
    checkout_flow,
    level_2_price,
    level_3_price,
    level_4_price,
    level_5_price
  } = req.body;

  // =======================================================
  // BASIC VALIDATION
  // =======================================================
  if (!name || !String(name).trim()) {
    return res.status(400).send('Product name is required.');
  }

  // =======================================================
  // DELIVERY MODE
  // =======================================================
  const dm = (delivery_mode || 'manual')
    .toString()
    .toLowerCase()
    .trim();

  const safeDeliveryMode =
    ['manual', 'stock'].includes(dm)
      ? dm
      : 'manual';

  // =======================================================
  // PRICING MODE
  // =======================================================
  const pm = (pricing_mode || 'fixed')
    .toString()
    .toLowerCase()
    .trim();

  const safePricingMode =
    ['fixed', 'options'].includes(pm)
      ? pm
      : 'fixed';

  // =======================================================
  // CHECKOUT FLOW
  // =======================================================
  const cf = (checkout_flow || 'player_id')
    .toString()
    .toLowerCase()
    .trim();

  const safeCheckoutFlow =
    ['player_id', 'account_choice', 'no_details'].includes(cf)
      ? cf
      : 'player_id';

  const requires_player_id =
    safeCheckoutFlow === 'player_id' &&
    (
      req.body.requires_player_id === '1' ||
      req.body.requires_player_id === 'on'
    )
      ? 1
      : 0;

  const is_out_of_stock =
    (
      req.body.is_out_of_stock === '1' ||
      req.body.is_out_of_stock === 'on'
    )
      ? 1
      : 0;

  // =======================================================
  // DEALER PRICING
  // =======================================================
  const dealerPricingEnabled =
    (
      req.body.dealer_pricing_enabled === '1' ||
      req.body.dealer_pricing_enabled === 'on'
    )
      ? 1
      : 0;

  const parseOptionalDealerPrice = (value) => {
    if (
      value === undefined ||
      value === null ||
      String(value).trim() === ''
    ) {
      return null;
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) {
      return NaN;
    }

    return parsed;
  };

  // =======================================================
  // FIXED PRICES
  // =======================================================
  let safePrice = 0;

  let cleanLevel2Price = null;
  let cleanLevel3Price = null;
  let cleanLevel4Price = null;
  let cleanLevel5Price = null;

  // =======================================================
  // OPTIONS
  // =======================================================
  let normalizedOptions = [];

  try {
    // =====================================================
    // FIXED MODE
    // =====================================================
    if (safePricingMode === 'fixed') {
      safePrice = Number(price);

      if (
        !Number.isFinite(safePrice) ||
        safePrice < 0
      ) {
        return res.status(400).send('Invalid retail price.');
      }

      if (dealerPricingEnabled === 1) {
        cleanLevel2Price =
          parseOptionalDealerPrice(level_2_price);

        cleanLevel3Price =
          parseOptionalDealerPrice(level_3_price);

        cleanLevel4Price =
          parseOptionalDealerPrice(level_4_price);

        cleanLevel5Price =
          parseOptionalDealerPrice(level_5_price);

        if (
          [
            cleanLevel2Price,
            cleanLevel3Price,
            cleanLevel4Price,
            cleanLevel5Price
          ].some(value => Number.isNaN(value))
        ) {
          return res
            .status(400)
            .send('One or more dealer prices are invalid.');
        }
      }

    // =====================================================
    // OPTIONS MODE
    // =====================================================
    } else {
      const rawOptions = req.body.options || {};

      const optionList =
        Array.isArray(rawOptions)
          ? rawOptions
          : Object.values(rawOptions);

      normalizedOptions = optionList
        .map(opt => ({
          id: Number(opt?.id),

          option_label:
            opt?.option_label
              ?.toString()
              .trim() || '',

          option_value:
            opt?.option_value
              ?.toString()
              .trim() || '',

          price:
            Number(opt?.price),

          level_2_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(opt?.level_2_price)
              : null,

          level_3_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(opt?.level_3_price)
              : null,

          level_4_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(opt?.level_4_price)
              : null,

          level_5_price:
            dealerPricingEnabled
              ? parseOptionalDealerPrice(opt?.level_5_price)
              : null,

          sort_order:
            Number(opt?.sort_order || 0),

          is_active:
            (
              String(opt?.is_active || '0') === '1' ||
              String(opt?.is_active || '').toLowerCase() === 'on'
            )
              ? 1
              : 0
        }))
        .filter(opt => opt.option_label !== '');

      if (!normalizedOptions.length) {
        return res
          .status(400)
          .send('At least one option is required.');
      }

      const invalidRetailOption =
        normalizedOptions.find(
          opt =>
            !Number.isInteger(opt.id) ||
            opt.id <= 0 ||
            !Number.isFinite(opt.price) ||
            opt.price < 0
        );

      if (invalidRetailOption) {
        return res
          .status(400)
          .send('One or more options are invalid.');
      }

      const invalidDealerOption =
        normalizedOptions.find(opt =>
          [
            opt.level_2_price,
            opt.level_3_price,
            opt.level_4_price,
            opt.level_5_price
          ].some(value => Number.isNaN(value))
        );

      if (invalidDealerOption) {
        return res
          .status(400)
          .send('One or more option dealer prices are invalid.');
      }

      // products.price remains a retail fallback.
      const firstActive =
        normalizedOptions.find(
          opt => opt.is_active === 1
        );

      const fallbackOption =
        firstActive || normalizedOptions[0];

      safePrice = Number(fallbackOption.price);

      if (
        !Number.isFinite(safePrice) ||
        safePrice < 0
      ) {
        return res.status(400).send('Invalid option price.');
      }
    }

    // =======================================================
    // DATABASE TRANSACTION
    // =======================================================
    const conn = await promisePool.getConnection();

    try {
      await conn.beginTransaction();

      // Make sure product still exists and lock its row.
      const [existingProducts] = await conn.query(
        `
          SELECT id, api_enabled
          FROM products
          WHERE id = ?
          LIMIT 1
          FOR UPDATE
        `,
        [productId]
      );

      if (!existingProducts.length) {
        await conn.rollback();
        return res.status(404).send('Product not found.');
      }

      // =====================================================
      // RESELLER API ACCESS
      // =====================================================
      // Preserve current value if the form does not contain
      // the API field. An unchecked checkbox sends no value,
      // so the EJS form must include a hidden marker.
      const apiFieldPresent =
        Object.prototype.hasOwnProperty.call(
          req.body,
          'api_enabled_present'
        );

      const apiEnabled = apiFieldPresent
        ? (req.body.api_enabled === '1' ? 1 : 0)
        : Number(existingProducts[0].api_enabled) === 1
          ? 1
          : 0;

      // =====================================================
      // UPDATE PRODUCT
      // =====================================================
      const sql = `
        UPDATE products
        SET
          name = ?,
          price = ?,

          dealer_pricing_enabled = ?,
          level_2_price = ?,
          level_3_price = ?,
          level_4_price = ?,
          level_5_price = ?,

          image = ?,
          main_category = ?,
          sub_category = ?,
          sub_category_image = ?,

          requires_player_id = ?,
          player_id_label = ?,

          notes = ?,
          description = ?,

          is_out_of_stock = ?,
          delivery_mode = ?,
          pricing_mode = ?,
          api_enabled = ?,
          checkout_flow = ?

        WHERE id = ?
        LIMIT 1
      `;

      const values = [
        name.trim(),
        safePrice,

        dealerPricingEnabled,
        cleanLevel2Price,
        cleanLevel3Price,
        cleanLevel4Price,
        cleanLevel5Price,

        (image || '').trim() || null,
        (main_category || '').trim() || null,
        (sub_category || '').trim() || null,
        (sub_category_image || '').trim() || null,

        requires_player_id,

        safeCheckoutFlow === 'player_id' &&
        player_id_label?.trim()
          ? player_id_label.trim()
          : null,

        notes?.trim()
          ? notes.trim()
          : null,

        description?.trim()
          ? description.trim()
          : null,

        is_out_of_stock,
        safeDeliveryMode,
        safePricingMode,
        apiEnabled,
        safeCheckoutFlow,

        productId
      ];

      await conn.query(sql, values);

      // =====================================================
      // UPDATE OPTIONS
      // =====================================================
      if (safePricingMode === 'options') {
        for (const opt of normalizedOptions) {
          // product_id prevents editing an option
          // belonging to another product.
          const [updateResult] = await conn.query(
            `
              UPDATE product_checkout_options
              SET
                option_label = ?,
                option_value = ?,
                price = ?,
                level_2_price = ?,
                level_3_price = ?,
                level_4_price = ?,
                level_5_price = ?,
                sort_order = ?,
                is_active = ?
              WHERE id = ?
                AND product_id = ?
              LIMIT 1
            `,
            [
              opt.option_label,
              opt.option_value || null,
              opt.price,

              opt.level_2_price,
              opt.level_3_price,
              opt.level_4_price,
              opt.level_5_price,

              opt.sort_order,
              opt.is_active,

              opt.id,
              productId
            ]
          );

          if (updateResult.affectedRows !== 1) {
            throw new Error(
              `Invalid option ${opt.id} for product ${productId}`
            );
          }
        }
      } else {
        // Fixed mode:
        // Preserve old option rows to prevent data loss.
      }

      // =====================================================
      // COMMIT
      // =====================================================
      await conn.commit();

      return res.redirect('/admin/products');

    } catch (err) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error(
          '❌ Product rollback failed:',
          rollbackError?.message || rollbackError
        );
      }

      console.error(
        '❌ Error updating product:',
        err?.message || err
      );

      return res
        .status(500)
        .send('Database error during update.');

    } finally {
      conn.release();
    }

  } catch (err) {
    console.error(
      '❌ POST /admin/products/edit/:id error:',
      err?.message || err
    );

    return res.status(500).send('Server error.');
  }
});


app.get('/admin/products/:id/stock', checkAdmin, (req, res) => {
  const productId = Number(req.params.id);

  const sqlProduct = `
    SELECT p.*,
      (
        SELECT COUNT(*)
        FROM product_stock_items psi
        WHERE psi.product_id = p.id AND psi.status = 'available'
      ) AS stock_count
    FROM products p
    WHERE p.id = ?
    LIMIT 1
  `;

  db.query(sqlProduct, [productId], (err, rows) => {
    if (err || !rows || !rows.length) {
      console.error('❌ Stock page product error:', err?.message || err);
      return res.status(404).send('Product not found');
    }

    const product = rows[0];
    product.delivery_mode = (product.delivery_mode || 'manual').toString().toLowerCase();

    const stockCount = Number(product.stock_count || 0);

    const sqlItems = `
      SELECT id, delivery_text, status, created_at
      FROM product_stock_items
      WHERE product_id = ? AND status = 'available'
      ORDER BY id DESC
      LIMIT 200
    `;

    db.query(sqlItems, [productId], (e2, stockItems) => {
      if (e2) {
        console.error('❌ Stock items error:', e2?.message || e2);
        stockItems = [];
      }

      res.render('admin-product-stock', {
        user: req.session.user,
        product,
        stockCount,
        stockItems
      });
    });
  });
});


// ✅ Add stock items (bulk)
app.post('/admin/products/:id/stock/add', checkAdmin, (req, res) => {
  const productId = Number(req.params.id);
  const raw = (req.body.items || '').toString();

  const lines = raw
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  if (!lines.length) {
    return res.redirect(`/admin/products/${productId}/stock`);
  }

  const values = lines.map(t => [productId, t, 'available']);

  const sql = `
    INSERT INTO product_stock_items (product_id, delivery_text, status)
    VALUES ?
  `;

  db.query(sql, [values], (err) => {
    if (err) {
      console.error('❌ Add stock error:', err?.message || err);
    }
    res.redirect(`/admin/products/${productId}/stock`);
  });
});


// ✅ Delete one stock item
app.post('/admin/products/:id/stock/delete/:stockId', checkAdmin, (req, res) => {
  const productId = Number(req.params.id);
  const stockId = Number(req.params.stockId);

  const sql = `
    DELETE FROM product_stock_items
    WHERE id = ? AND product_id = ? AND status = 'available'
    LIMIT 1
  `;

  db.query(sql, [stockId, productId], (err) => {
    if (err) {
      console.error('❌ Delete stock item error:', err?.message || err);
    }
    res.redirect(`/admin/products/${productId}/stock`);
  });
});


// ✅ Clear all available stock items (optional but useful)
app.post('/admin/products/:id/stock/clear', checkAdmin, (req, res) => {
  const productId = Number(req.params.id);

  const sql = `
    DELETE FROM product_stock_items
    WHERE product_id = ? AND status = 'available'
  `;

  db.query(sql, [productId], (err) => {
    if (err) {
      console.error('❌ Clear stock error:', err?.message || err);
    }
    res.redirect(`/admin/products/${productId}/stock`);
  });
});




/* =====================================================
   AK CELL ADMIN ORDERS
   Server-side pagination, search, filtering and sorting
===================================================== */

app.get('/admin/orders', checkAdmin, async (req, res) => {
  try {
    const pageSize = 25;

    const rawPage = String(req.query.page || '1');

    const requestedPage = /^[1-9]\d{0,5}$/.test(rawPage)
      ? Number(rawPage)
      : 1;

    const search = typeof req.query.q === 'string'
      ? req.query.q.trim().slice(0, 100)
      : '';

    const validStatuses = [
      'Waiting',
      'In progress',
      'Accepted',
      'Partial',
      'Rejected'
    ];

    const status = validStatuses.includes(req.query.status)
      ? req.query.status
      : '';

    const source = ['website', 'reseller_api'].includes(req.query.source)
      ? req.query.source
      : '';

    const validSorts = [
      'newest',
      'oldest',
      'priceHigh',
      'priceLow'
    ];

    const sort = validSorts.includes(req.query.sort)
      ? req.query.sort
      : 'newest';

    // ==========================================
    // 1. Build filters
    // ==========================================

    const conditions = [];
    const params = [];

    if (status) {
      conditions.push('o.status = ?');
      params.push(status);
    }

    if (source === 'reseller_api') {
      conditions.push(
        "o.order_channel = 'reseller_api'"
      );
    } else if (source === 'website') {
      conditions.push(
        "(o.order_channel IS NULL OR o.order_channel <> 'reseller_api')"
      );
    }

    if (search) {
      const escapedSearch = search.replace(
        /[\\%_]/g,
        '\\$&'
      );

      const like = `%${escapedSearch}%`;

      const searchConditions = [
        "u.username LIKE ? ESCAPE '\\\\'",
        "o.productName LIKE ? ESCAPE '\\\\'",
        "o.order_details LIKE ? ESCAPE '\\\\'",
        "o.admin_reply LIKE ? ESCAPE '\\\\'"
      ];

      params.push(like, like, like, like);

      if (
        /^[1-9]\d*$/.test(search) &&
        Number.isSafeInteger(Number(search))
      ) {
        searchConditions.push('o.id = ?');
        params.push(Number(search));
      }

      conditions.push(
        `(${searchConditions.join(' OR ')})`
      );
    }

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // ==========================================
    // 2. Safe sorting
    // ==========================================

    const sortMap = {
      newest: 'o.purchaseDate DESC, o.id DESC',
      oldest: 'o.purchaseDate ASC, o.id ASC',
      priceHigh: 'o.price DESC, o.id DESC',
      priceLow: 'o.price ASC, o.id DESC'
    };

    const orderBy = sortMap[sort];

    // ==========================================
    // 3. Global statistics
    // ==========================================

    const [[statsRow]] = await promisePool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(status = 'Waiting'), 0) AS waiting,
        COALESCE(SUM(status = 'Accepted'), 0) AS accepted,
        COALESCE(SUM(status = 'Rejected'), 0) AS rejected,
        COALESCE(
          SUM(order_channel = 'reseller_api'),
          0
        ) AS apiOrders
      FROM orders
    `);

    const summary = {
      total: Number(statsRow.total || 0),
      waiting: Number(statsRow.waiting || 0),
      accepted: Number(statsRow.accepted || 0),
      rejected: Number(statsRow.rejected || 0),
      apiOrders: Number(statsRow.apiOrders || 0)
    };

    // ==========================================
    // 4. Count matching orders
    // ==========================================

    const [[countRow]] = await promisePool.query(
      `SELECT COUNT(*) AS total
       FROM orders o
       INNER JOIN users u ON u.id = o.userId
       ${whereSql}`,
      params
    );

    const filteredTotal = Number(countRow.total || 0);

    const totalPages = Math.max(
      1,
      Math.ceil(filteredTotal / pageSize)
    );

    const page = Math.min(requestedPage, totalPages);

    const offset = (page - 1) * pageSize;

    // ==========================================
    // 5. Fetch only requested page
    // ==========================================

    const [orders] = await promisePool.query(
      `SELECT
         o.id,
         o.userId,
         o.productName,
         o.price,
         o.purchaseDate,
         o.order_details,
         o.status,
         o.admin_reply,
         o.order_channel,
         u.username
       FROM orders o
       INNER JOIN users u ON u.id = o.userId
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    // ==========================================
    // 6. Render
    // ==========================================

    return res.render('admin-orders', {
      user: req.session.user,
      orders,

      summary,

      pagination: {
        page,
        pageSize,
        total: filteredTotal,
        totalPages,
        from: filteredTotal > 0 ? offset + 1 : 0,
        to: Math.min(offset + pageSize, filteredTotal)
      },

      filters: {
        search,
        status,
        source,
        sort
      }
    });

  } catch (error) {
    console.error(
      '❌ Admin orders listing error:',
      error
    );

    return res.status(503).send(
      'Unable to load orders. Please try again.'
    );
  }
});


/* =====================================================
   SAFE ADMIN RETURN URL
   Preserve pagination and filters after updating order
===================================================== */

function getSafeAdminOrdersReturnUrl(value) {
  const fallback = '/admin/orders';

  if (typeof value !== 'string' || value.length > 1000) {
    return fallback;
  }

  try {
    // Reject external URLs, protocol-relative URLs and
    // malformed redirect targets.
    if (!value.startsWith('/admin/orders')) {
      return fallback;
    }

    const parsed = new URL(
      value,
      'https://akcell.internal'
    );

    if (
      parsed.origin !== 'https://akcell.internal' ||
      parsed.pathname !== '/admin/orders'
    ) {
      return fallback;
    }

    const allowed = new URLSearchParams();

    const page = parsed.searchParams.get('page');
    const q = parsed.searchParams.get('q');
    const status = parsed.searchParams.get('status');
    const source = parsed.searchParams.get('source');
    const sort = parsed.searchParams.get('sort');

    if (page && /^[1-9]\d{0,5}$/.test(page)) {
      allowed.set('page', page);
    }

    if (q) {
      allowed.set('q', q.slice(0, 100));
    }

    if (
      ['Waiting', 'In progress', 'Accepted',
       'Partial', 'Rejected'].includes(status)
    ) {
      allowed.set('status', status);
    }

    if (['website', 'reseller_api'].includes(source)) {
      allowed.set('source', source);
    }

    if (
      ['newest', 'oldest', 'priceHigh',
       'priceLow'].includes(sort)
    ) {
      allowed.set('sort', sort);
    }

    const queryString = allowed.toString();

    return fallback + (
      queryString ? '?' + queryString : ''
    );

  } catch (_) {
    return fallback;
  }
}


/* =====================================================
   ADMIN ORDER STATUS UPDATE
   Atomic refund and spending accounting
   Original financial workflow preserved
===================================================== */

app.post('/admin/order/update/:id', checkAdmin, async (req, res) => {
  const orderId = Number(req.params.id);

  const { status: rawStatus, admin_reply } = req.body;

  const returnUrl = getSafeAdminOrdersReturnUrl(
    req.body.return_to
  );

  // ==========================================
  // 1. Validate request
  // ==========================================

  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return res.status(400).send('Invalid order ID.');
  }

  const normalizedStatus = String(rawStatus || '')
    .trim()
    .toLowerCase();

  const statusMap = {
    waiting: 'Waiting',
    pending: 'Waiting',
    accepted: 'Accepted',
    rejected: 'Rejected'
  };

  const status = statusMap[normalizedStatus];

  if (!status) {
    return res.status(400).send(
      'Invalid order status.'
    );
  }

  if (
    typeof admin_reply !== 'string' &&
    admin_reply != null
  ) {
    return res.status(400).send(
      'Invalid admin reply.'
    );
  }

  const adminReply = String(admin_reply ?? '').trim();

  let conn = null;
  let transactionStarted = false;
  let committed = false;

  let shouldRecalculateLevel = false;
  let shouldNotifyTelegram = false;
  let userIdFromOrder = null;

  try {
    conn = await promisePool.getConnection();

    await conn.beginTransaction();
    transactionStarted = true;

    // ==========================================
    // 2. Lock order row
    // ==========================================

    const [[order]] = await conn.query(
      `SELECT *
       FROM orders
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );

    if (!order) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(404).send(
        'Order not found.'
      );
    }

    const oldStatus = String(
      order.status || ''
    ).trim();

    const oldNormalized = oldStatus.toLowerCase();

    const orderPrice = Number(order.price);
    const userId = Number(order.userId);

    userIdFromOrder = userId;

    if (
      !Number.isFinite(orderPrice) ||
      orderPrice < 0 ||
      !Number.isSafeInteger(userId) ||
      userId <= 0
    ) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(400).send(
        'Invalid order data.'
      );
    }

    // ==========================================
    // 3. Same status: update reply only
    // ==========================================

    if (
      normalizedStatus === oldNormalized ||
      (
        normalizedStatus === 'pending' &&
        oldNormalized === 'waiting'
      )
    ) {
      await conn.query(
        `UPDATE orders
         SET admin_reply = ?
         WHERE id = ?`,
        [adminReply, orderId]
      );

      await conn.commit();

      transactionStarted = false;
      committed = true;

      console.log(
        `✅ Order #${orderId}: admin reply updated.`
      );

      return res.redirect(returnUrl);
    }

    // ==========================================
    // 4. Block terminal-state transitions
    // ==========================================

    if (
      oldNormalized === 'accepted' ||
      oldNormalized === 'rejected'
    ) {
      await conn.rollback();
      transactionStarted = false;

      console.warn(
        `⚠️ Blocked order transition: ` +
        `#${orderId} ${oldStatus} -> ${status}`
      );

      return res.status(409).send(
        `Order #${orderId} is already ${oldStatus}. ` +
        'Completed orders cannot change status.'
      );
    }

    // Only Waiting/Pending can transition.
    if (
      oldNormalized !== 'waiting' &&
      oldNormalized !== 'pending'
    ) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(409).send(
        `Cannot change order from ${oldStatus} to ${status}.`
      );
    }

    // Don't move an existing order back to Waiting.
    if (status === 'Waiting') {
      await conn.rollback();
      transactionStarted = false;

      return res.status(409).send(
        'Order is already awaiting processing.'
      );
    }

    // ==========================================
    // 5. REJECTED: refund exactly once
    // ==========================================

    if (status === 'Rejected') {
      const [refundResult] = await conn.query(
        `UPDATE users
         SET balance = balance + ?
         WHERE id = ?`,
        [orderPrice, userId]
      );

      if (refundResult.affectedRows !== 1) {
        throw new Error(
          `Refund failed: user #${userId} not found.`
        );
      }

      await conn.query(
        `INSERT INTO transactions
           (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [
          userId,
          orderPrice,
          `Refund for rejected order #${orderId}`
        ]
      );

      const notificationMessage =
        `❌ تم رفض طلبك (${order.productName})، ` +
        `وتم استرجاع المبلغ (${orderPrice.toFixed(2)}$) ` +
        `إلى رصيدك.`;

      await conn.query(
        `INSERT INTO notifications
           (user_id, message, created_at, is_read)
         VALUES (?, ?, NOW(), 0)`,
        [userId, notificationMessage]
      );

      await conn.query(
        `UPDATE orders
         SET status = 'Rejected',
             admin_reply = ?
         WHERE id = ?`,
        [adminReply, orderId]
      );

      shouldNotifyTelegram = true;

      console.log(
        `💰 Order #${orderId}: refund prepared ` +
        `for $${orderPrice.toFixed(2)}`
      );
    }

    // ==========================================
    // 6. ACCEPTED: count spending once
    // ==========================================

    else if (status === 'Accepted') {
      await conn.query(
        `UPDATE orders
         SET status = 'Accepted',
             admin_reply = ?
         WHERE id = ?`,
        [adminReply, orderId]
      );

      const [spendingResult] = await conn.query(
        `UPDATE users
         SET total_spent = COALESCE(total_spent, 0) + ?
         WHERE id = ?`,
        [orderPrice, userId]
      );

      if (spendingResult.affectedRows !== 1) {
        throw new Error(
          `Spending update failed: user #${userId} not found.`
        );
      }

      shouldRecalculateLevel = true;
      shouldNotifyTelegram = true;

      console.log(
        `✅ Order #${orderId}: acceptance prepared.`
      );
    }

    // ==========================================
    // 7. Commit all database changes
    // ==========================================

    await conn.commit();

    transactionStarted = false;
    committed = true;

    console.log(
      `✅ Order #${orderId}: ` +
      `${oldStatus} -> ${status} committed.`
    );

  } catch (error) {
    console.error(
      '❌ admin/order/update failed:',
      error
    );

    if (conn && transactionStarted) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error(
          '❌ Order rollback failed:',
          rollbackError
        );
      }
    }

    return res.status(500).send(
      'Error updating order. Please check its current status.'
    );

  } finally {
    if (conn) {
      conn.release();
    }
  }

  // ==========================================
  // 8. Post-commit operations
  // ==========================================

  if (committed && shouldRecalculateLevel) {
    try {
      await recalcUserLevel(userIdFromOrder);
    } catch (levelError) {
      console.error(
        '⚠️ Level recalculation error:',
        levelError
      );
    }
  }

  if (committed && shouldNotifyTelegram) {
    withTimeout(
      sendOrderStatusTelegram(
        orderId,
        status,
        adminReply
      )
    ).catch(error => {
      console.error(
        '⚠️ Telegram notification error:',
        error.message
      );
    });
  }

  // ==========================================
  // 9. Return to same pagination page
  // ==========================================

  return res.redirect(returnUrl);
});




app.post('/admin/products/delete/:id', checkAdmin, (req, res) => {
    const productId = req.params.id;
    const sql = "DELETE FROM products WHERE id = ?";
    
    db.query(sql, [productId], function(err) {
        if (err) {
            console.error("Delete error:", err.message);
            // في حال حدوث خطأ، أرسل رد خطأ
            return res.status(500).json({ success: false, message: 'Failed to delete product.' });
        }
        
        if (this.changes === 0) {
            // إذا لم يتم العثور على المنتج
            return res.status(404).json({ success: false, message: 'Product not found.' });
        }
        
        // في حال النجاح، أرسل رد نجاح
        res.json({ success: true, message: 'Product deleted successfully.' });
    });
});


// مسار لعرض صفحة التحكم بمنتجات الـ API
app.get('/admin/api-products', checkAdmin, async (req, res) => {
  try {
    const query = (sql, params = []) =>
      new Promise((resolve, reject) => {
        db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
      });

    // Params
    const limit = 20;

    // 🔎 Search
    const qRaw = (req.query.q || '').trim();
    const q = qRaw.toLowerCase();

    // Page (initial)
    let page = parseInt(req.query.page, 10) || 1;
    if (page < 1) page = 1;

    // 1) Get API products
    const apiProducts = await getCachedAPIProducts();

    // 2) Get only needed columns from custom table (lighter than SELECT *)
    const customSql = `
      SELECT product_id, active, custom_price, custom_image
      FROM selected_api_products
    `;
    const customProducts = await query(customSql);

    const customProductMap = new Map(
      customProducts.map(p => [parseInt(p.product_id, 10), p])
    );

    // 3) Merge API + custom
    const displayProducts = apiProducts.map(apiProduct => {
      const customData = customProductMap.get(Number(apiProduct.id)) || {};
      return {
        ...apiProduct,
        is_selected: !!customData.active,
        custom_price: customData.custom_price ?? null,
        custom_image: customData.custom_image ?? null
      };
    });

    // 4) Filter before pagination
    const filtered = q
      ? displayProducts.filter(p => {
          const name = (p.name || '').toLowerCase();
          return name.includes(q) || String(p.id).includes(q);
        })
      : displayProducts;

    // 5) Compute pages after filtering + clamp page
    const totalProducts = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalProducts / limit));

    if (page > totalPages) page = totalPages;

    const offset = (page - 1) * limit;
    const paginatedProducts = filtered.slice(offset, offset + limit);

    // 6) Render
    res.render('admin-api-products', {
      user: req.session.user,
      products: paginatedProducts,
      currentPage: page,
      totalPages,
      q: qRaw
    });

  } catch (error) {
    console.error("API Error in /admin/api-products:", error.stack || error.message);
    res.status(500).send("❌ Error loading API products.");
  }
});

// مسار لإضافة أو إزالة منتج من الـ API
app.post('/admin/api-products/toggle', checkAdmin, (req, res) => {
  const { productId, isActive } = req.body;

  const on = (isActive === true || isActive === 'true' || isActive === 1 || isActive === '1');

  if (on) {
    const sql = `
      INSERT INTO selected_api_products (product_id, active)
      VALUES (?, TRUE)
      ON DUPLICATE KEY UPDATE active = TRUE
    `;
    db.query(sql, [productId], (err) => {
      if (err) {
        console.error("❌ Toggle activate error:", err);
        return res.json({ success: false, error: err.code || 'DB_ERROR' });
      }
      res.json({ success: true, status: 'activated' });
    });
  } else {
    const sql = `UPDATE selected_api_products SET active = FALSE WHERE product_id = ?`;
    db.query(sql, [productId], (err) => {
      if (err) {
        console.error("❌ Toggle deactivate error:", err);
        return res.json({ success: false, error: err.code || 'DB_ERROR' });
      }
      res.json({ success: true, status: 'deactivated' });
    });
  }
});

app.post('/admin/api-products/sync', checkAdmin, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const rid = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const startedAt = Date.now();

  try {
    // ✅ Lock using app.locals (no global var needed)
    if (app.locals.__apiProductsSyncLock) {
      return res.status(429).json({
        success: false,
        message: 'Sync already running. Please wait a moment.',
        rid
      });
    }
    app.locals.__apiProductsSyncLock = true;

    // ✅ Load provider function safely
    let getCachedAPIProducts;
    try {
      ({ getCachedAPIProducts } = require('./utils/getCachedAPIProducts'));
    } catch (e) {
      console.error(`❌ [${rid}] require getCachedAPIProducts failed:`, e);
      return res.status(500).json({
        success: false,
        message: 'Server misconfiguration: getCachedAPIProducts not found.',
        rid
      });
    }

    // ✅ Force refresh toggle
    const forceQ = String(req.query.force || '').toLowerCase();
    const forceH = String(req.headers['x-force-refresh'] || '').toLowerCase();
    const forceRefresh = (forceQ === '1' || forceQ === 'true' || forceH === '1' || forceH === 'true');

    // ✅ Timeout wrapper
    const TIMEOUT_MS = 20000;
    const withTimeout = (p, ms) =>
      Promise.race([
        p,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Sync timeout after ${ms}ms`)), ms))
      ]);

    // ✅ Run
    let list;
    let usedForce = false;

    try {
      if (forceRefresh) {
        usedForce = true;
        // may be ignored if function doesn't accept args
        list = await withTimeout(getCachedAPIProducts({ forceRefresh: true, force: true }), TIMEOUT_MS);
      } else {
        list = await withTimeout(getCachedAPIProducts(), TIMEOUT_MS);
      }
    } catch (e1) {
      // fallback no-args
      list = await withTimeout(getCachedAPIProducts(), TIMEOUT_MS);
    }

    if (!Array.isArray(list)) {
      return res.status(500).json({
        success: false,
        message: 'Invalid provider response (expected array).',
        type: typeof list,
        rid
      });
    }

    const tookMs = Date.now() - startedAt;
    const sample = list[0] || null;

    return res.status(200).json({
      success: true,
      message: `Sync done. Products loaded: ${list.length}`,
      total: list.length,
      usedForce,
      tookMs,
      rid,
      sampleKeys: sample ? Object.keys(sample).slice(0, 25) : []
    });

  } catch (err) {
    console.error(`❌ [${rid}] Sync route unexpected error:`, err);
    return res.status(500).json({
      success: false,
      message: 'Server error during sync.',
      detail: err.message,
      rid
    });
  } finally {
    // ✅ Always release lock
    app.locals.__apiProductsSyncLock = false;
  }
});


app.get(
  '/admin/fivesim-services/edit',
  checkAdmin,
  async (req, res) => {
    const countryId = Number(req.query.country_id);
    const serviceId = Number(req.query.service_id);

    if (
      !Number.isInteger(countryId) ||
      countryId <= 0 ||
      !Number.isInteger(serviceId) ||
      serviceId <= 0
    ) {
      return res
        .status(400)
        .send('Invalid service or country');
    }

    try {
      const [[item]] = await promisePool.query(
        `
        SELECT
          /* Country */
          fc.id AS country_id,
          fc.code AS country_code,
          fc.custom_name AS country_custom_name,
          fc.iso,
          fc.prefix,
          fc.image AS country_image,

          /* Service */
          fs.id AS service_id,
          fs.product_code,
          fs.provider_name,
          fs.custom_name AS service_custom_name,
          fs.image AS service_image,

          /* Store */
          fsi.custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,
          fsi.is_featured,
          fsi.sort_order,

          /* Provider */
          MIN(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock,0)=0
               AND fp.provider_price > 0
              THEN fp.provider_price
            END
          ) AS cheapest_provider_price,

          SUM(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock,0)=0
              THEN fp.available_count
              ELSE 0
            END
          ) AS total_available,

          COUNT(
            DISTINCT CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock,0)=0
              THEN fp.operator_id
            END
          ) AS available_operators

        FROM fivesim_prices fp

        INNER JOIN fivesim_countries fc
          ON fc.id = fp.country_id

        INNER JOIN fivesim_services fs
          ON fs.id = fp.service_id

        LEFT JOIN fivesim_store_items fsi
          ON fsi.country_id = fp.country_id
         AND fsi.service_id = fp.service_id

        WHERE
          fp.country_id = ?
          AND fp.service_id = ?

        GROUP BY
          fc.id,
          fc.code,
          fc.custom_name,
          fc.iso,
          fc.prefix,
          fc.image,

          fs.id,
          fs.product_code,
          fs.provider_name,
          fs.custom_name,
          fs.image,

          fsi.custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,
          fsi.is_featured,
          fsi.sort_order
        `,
        [
          countryId,
          serviceId
        ]
      );

      if (!item) {
        return res
          .status(404)
          .send('Service not found');
      }

      const returnTo =
        String(req.query.return_to || '')
          .startsWith('/admin/fivesim-services')
          ? req.query.return_to
          : '/admin/fivesim-services';

      return res.render(
        'admin-fivesim-service-edit',
        {
          user: req.session.user,
          item,
          returnTo
        }
      );

    } catch (error) {
      console.error(
        '❌ GET /admin/fivesim-services/edit:',
        error
      );

      return res
        .status(500)
        .send(
          'Failed to load edit page'
        );
    }
  }
);

// =====================================================
// Admin: Virtual Numbers Services
// =====================================================
app.get(
  '/admin/fivesim-services',
  checkAdmin,
  async (req, res) => {
    const search = String(req.query.search || '')
      .trim()
      .slice(0, 100);

    const countryId = String(
      req.query.country_id || 'all'
    ).trim();

    const requestedStatus = String(
      req.query.status || 'all'
    )
      .trim()
      .toLowerCase();

    const status = [
      'all',
      'active',
      'inactive'
    ].includes(requestedStatus)
      ? requestedStatus
      : 'all';

    const requestedPage = Math.max(
      Number.parseInt(req.query.page || '1', 10) || 1,
      1
    );

    const limit = 50;

    try {
      // ===============================================
      // Filters
      // ===============================================

      const where = [];
      const params = [];

      if (search) {
        const term = `%${search.toLowerCase()}%`;

        where.push(`
          (
            LOWER(COALESCE(fs.product_code, '')) LIKE ?
            OR LOWER(COALESCE(fs.provider_name, '')) LIKE ?
            OR LOWER(COALESCE(fs.custom_name, '')) LIKE ?
            OR LOWER(COALESCE(fsi.custom_name, '')) LIKE ?
            OR LOWER(COALESCE(fc.code, '')) LIKE ?
            OR LOWER(COALESCE(fc.custom_name, '')) LIKE ?
          )
        `);

        params.push(
          term,
          term,
          term,
          term,
          term,
          term
        );
      }

      if (
        countryId !== 'all' &&
        /^\d+$/.test(countryId)
      ) {
        where.push('fc.id = ?');
        params.push(Number(countryId));
      }

      if (status === 'active') {
        where.push('COALESCE(fsi.is_active, 0) = 1');
      } else if (status === 'inactive') {
        where.push(`
          (
            fsi.id IS NULL
            OR COALESCE(fsi.is_active, 0) = 0
          )
        `);
      }

      const whereSql = where.length
        ? `WHERE ${where.join(' AND ')}`
        : '';

      // ===============================================
      // Countries filter
      // ===============================================

      const [countries] = await promisePool.query(`
        SELECT
          id,
          code,
          custom_name,
          iso,
          prefix,
          image
        FROM fivesim_countries
        ORDER BY
          COALESCE(
            NULLIF(TRIM(custom_name), ''),
            code
          ) ASC
      `);

      // ===============================================
      // Total combinations count
      // ===============================================

      const countSql = `
        SELECT COUNT(*) AS total
        FROM (
          SELECT
            fp.country_id,
            fp.service_id

          FROM fivesim_prices fp

          INNER JOIN fivesim_countries fc
            ON fc.id = fp.country_id

          INNER JOIN fivesim_services fs
            ON fs.id = fp.service_id

          LEFT JOIN fivesim_store_items fsi
            ON fsi.country_id = fp.country_id
           AND fsi.service_id = fp.service_id

          ${whereSql}

          GROUP BY
            fp.country_id,
            fp.service_id
        ) AS grouped_items
      `;

      const [[countRow]] =
        await promisePool.query(
          countSql,
          params
        );

      const total = Number(
        countRow?.total || 0
      );

      const pages = Math.max(
        1,
        Math.ceil(total / limit)
      );

      const page = Math.min(
        requestedPage,
        pages
      );

      const offset = (page - 1) * limit;

      // ===============================================
      // Main grouped list
      // ===============================================

      const listSql = `
        SELECT
          fp.country_id,
          fp.service_id,

          /* Country */
          fc.code AS country_code,

          COALESCE(
            NULLIF(TRIM(fc.custom_name), ''),
            fc.code
          ) AS country_name,

          fc.iso AS country_iso,
          fc.prefix AS country_prefix,
          fc.image AS country_image,

          /* Service */
          fs.product_code,
          fs.provider_name,
          fs.custom_name AS service_custom_name,
          fs.image AS service_image,

          /* Store settings */
          fsi.id AS store_item_id,
          fsi.custom_name AS store_custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,
          fsi.is_featured,
          fsi.sort_order,

          /* Provider data */
          MIN(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
               AND fp.provider_price > 0
              THEN fp.provider_price
              ELSE NULL
            END
          ) AS cheapest_provider_price,

          SUM(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
               AND fp.provider_price > 0
              THEN fp.available_count
              ELSE 0
            END
          ) AS total_available,

          MAX(
            CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
              THEN fp.delivery_rate
              ELSE NULL
            END
          ) AS best_rate,

          COUNT(
            DISTINCT CASE
              WHEN fp.available_count > 0
               AND COALESCE(fp.is_out_of_stock, 0) = 0
               AND fp.provider_price > 0
              THEN fp.operator_id
              ELSE NULL
            END
          ) AS available_operators

        FROM fivesim_prices fp

        INNER JOIN fivesim_countries fc
          ON fc.id = fp.country_id

        INNER JOIN fivesim_services fs
          ON fs.id = fp.service_id

        LEFT JOIN fivesim_store_items fsi
          ON fsi.country_id = fp.country_id
         AND fsi.service_id = fp.service_id

        ${whereSql}

        GROUP BY
          fp.country_id,
          fp.service_id,

          fc.code,
          fc.custom_name,
          fc.iso,
          fc.prefix,
          fc.image,

          fs.product_code,
          fs.provider_name,
          fs.custom_name,
          fs.image,

          fsi.id,
          fsi.custom_name,
          fsi.store_image,
          fsi.checkout_description,
          fsi.checkout_notes,
          fsi.sell_price,
          fsi.selection_mode,
          fsi.minimum_rate,
          fsi.maximum_provider_price,
          fsi.is_active,
          fsi.is_featured,
          fsi.sort_order

        ORDER BY
          COALESCE(
            NULLIF(TRIM(fs.custom_name), ''),
            NULLIF(TRIM(fs.provider_name), ''),
            fs.product_code
          ) ASC,

          fp.service_id ASC,

          COALESCE(fsi.is_featured, 0) DESC,
          COALESCE(fsi.is_active, 0) DESC,
          COALESCE(fsi.sort_order, 0) ASC,

          COALESCE(
            NULLIF(TRIM(fc.custom_name), ''),
            fc.code
          ) ASC,

          fp.country_id ASC

        LIMIT ? OFFSET ?
      `;

      const [items] =
        await promisePool.query(
          listSql,
          [
            ...params,
            limit,
            offset
          ]
        );

      return res.render(
        'admin-fivesim-services',
        {
          user: req.session.user,

          items,
          countries,

          filters: {
            search,
            country_id: countryId,
            status
          },

          meta: {
            total,
            page,
            pages,
            limit
          }
        }
      );

    } catch (error) {
      console.error(
        '❌ GET /admin/fivesim-services:',
        {
          code: error.code,
          sqlState: error.sqlState,
          message: error.message || error
        }
      );

      return res
        .status(500)
        .send(
          'Failed to load virtual number services'
        );
    }
  }
);

// =====================================================
// Admin: Save Virtual Number Service
// =====================================================

app.post(
  '/admin/fivesim-services/save',
  checkAdmin,
  async (req, res) => {
    // =================================================
    // Helpers
    // =================================================

    function cleanText(value, maxLength) {
      const text = String(value ?? '').trim();

      if (!text) {
        return null;
      }

      return text.slice(0, maxLength);
    }

    function normalizeImagePath(value) {
      const imagePath = String(value ?? '').trim();

      if (!imagePath) {
        return null;
      }

      if (!imagePath.startsWith('/images/')) {
        throw new Error(
          'Image path must start with /images/'
        );
      }

      if (
        imagePath.includes('..') ||
        imagePath.includes('\\') ||
        imagePath.includes('?') ||
        imagePath.includes('#') ||
        imagePath.includes('\0')
      ) {
        throw new Error('Invalid image path');
      }

      if (imagePath.length > 255) {
        throw new Error(
          'Image path is too long'
        );
      }

      return imagePath;
    }

    function safeAdminReturnTo(value) {
      const returnTo = String(value ?? '').trim();

      if (
        returnTo === '/admin/fivesim-services' ||
        returnTo.startsWith(
          '/admin/fivesim-services?'
        )
      ) {
        return returnTo;
      }

      return '/admin/fivesim-services';
    }

    // =================================================
    // Identifiers
    // =================================================

    const countryId = Number(
      req.body.country_id
    );

    const serviceId = Number(
      req.body.service_id
    );

    if (
      !Number.isInteger(countryId) ||
      countryId <= 0 ||
      !Number.isInteger(serviceId) ||
      serviceId <= 0
    ) {
      return res
        .status(400)
        .send('Invalid service or country');
    }

    // =================================================
    // Store Content
    // =================================================

    const customName = cleanText(
      req.body.custom_name,
      150
    );

    const checkoutDescription = cleanText(
      req.body.checkout_description,
      2000
    );

    const checkoutNotes = cleanText(
      req.body.checkout_notes,
      2000
    );

    let storeImage;

    try {
      storeImage = normalizeImagePath(
        req.body.store_image
      );
    } catch (error) {
      return res
        .status(400)
        .send(error.message);
    }

    // =================================================
    // Pricing
    // =================================================

    const sellPrice = Number(
      req.body.sell_price
    );

    if (
      !Number.isFinite(sellPrice) ||
      sellPrice < 0 ||
      sellPrice > 99999999
    ) {
      return res
        .status(400)
        .send('Invalid sell price');
    }

    const roundedSellPrice = Number(
      sellPrice.toFixed(4)
    );

    const minimumRateRaw = Number(
      req.body.minimum_rate || 0
    );

    if (
      !Number.isFinite(minimumRateRaw) ||
      minimumRateRaw < 0 ||
      minimumRateRaw > 100
    ) {
      return res
        .status(400)
        .send(
          'Minimum rate must be between 0 and 100'
        );
    }

    const minimumRate = Number(
      minimumRateRaw.toFixed(2)
    );

    const maximumProviderPriceText =
      String(
        req.body.maximum_provider_price ?? ''
      ).trim();

    let maximumProviderPrice = null;

    if (maximumProviderPriceText !== '') {
      const parsedMaximumProviderPrice =
        Number(maximumProviderPriceText);

      if (
        !Number.isFinite(
          parsedMaximumProviderPrice
        ) ||
        parsedMaximumProviderPrice < 0 ||
        parsedMaximumProviderPrice > 99999999
      ) {
        return res
          .status(400)
          .send(
            'Invalid maximum provider price'
          );
      }

      maximumProviderPrice = Number(
        parsedMaximumProviderPrice.toFixed(4)
      );
    }

    // =================================================
    // Settings
    // =================================================

    const allowedSelectionModes =
      new Set([
        'cheapest',
        'balanced',
        'quality'
      ]);

    const requestedSelectionMode =
      String(
        req.body.selection_mode || ''
      )
        .trim()
        .toLowerCase();

    const selectionMode =
      allowedSelectionModes.has(
        requestedSelectionMode
      )
        ? requestedSelectionMode
        : 'balanced';

    const isActive =
      req.body.is_active === '1'
        ? 1
        : 0;

    const isFeatured =
      req.body.is_featured === '1'
        ? 1
        : 0;

    const parsedSortOrder =
      Number.parseInt(
        req.body.sort_order || '0',
        10
      );

    const sortOrder =
      Number.isInteger(parsedSortOrder)
        ? Math.max(
            -100000,
            Math.min(
              100000,
              parsedSortOrder
            )
          )
        : 0;

    const returnTo =
      safeAdminReturnTo(
        req.body.return_to
      );

    // =================================================
    // Database
    // =================================================

    try {
      const [[combination]] =
        await promisePool.query(
          `
          SELECT
            fc.id AS country_id,
            fs.id AS service_id

          FROM fivesim_countries fc

          CROSS JOIN fivesim_services fs

          WHERE fc.id = ?
            AND fs.id = ?

          LIMIT 1
          `,
          [
            countryId,
            serviceId
          ]
        );

      if (!combination) {
        return res
          .status(404)
          .send(
            'Country or service not found'
          );
      }

      /*
       * نتأكد كمان أن هالتركيبة موجودة فعلًا
       * عند المزود ضمن جدول الأسعار.
       */
      const [[providerCombination]] =
        await promisePool.query(
          `
          SELECT 1 AS found
          FROM fivesim_prices
          WHERE country_id = ?
            AND service_id = ?
          LIMIT 1
          `,
          [
            countryId,
            serviceId
          ]
        );

      if (!providerCombination) {
        return res
          .status(404)
          .send(
            'This provider combination is unavailable'
          );
      }

      await promisePool.query(
        `
        INSERT INTO fivesim_store_items
          (
            country_id,
            service_id,
            custom_name,
            store_image,
            checkout_description,
            checkout_notes,
            sell_price,
            selection_mode,
            minimum_rate,
            maximum_provider_price,
            is_active,
            is_featured,
            sort_order
          )
        VALUES
          (
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?
          )

        ON DUPLICATE KEY UPDATE
          custom_name =
            VALUES(custom_name),

          store_image =
            VALUES(store_image),

          checkout_description =
            VALUES(checkout_description),

          checkout_notes =
            VALUES(checkout_notes),

          sell_price =
            VALUES(sell_price),

          selection_mode =
            VALUES(selection_mode),

          minimum_rate =
            VALUES(minimum_rate),

          maximum_provider_price =
            VALUES(maximum_provider_price),

          is_active =
            VALUES(is_active),

          is_featured =
            VALUES(is_featured),

          sort_order =
            VALUES(sort_order),

          updated_at = NOW()
        `,
        [
          countryId,
          serviceId,
          customName,
          storeImage,
          checkoutDescription,
          checkoutNotes,
          roundedSellPrice,
          selectionMode,
          minimumRate,
          maximumProviderPrice,
          isActive,
          isFeatured,
          sortOrder
        ]
      );

      return res.redirect(returnTo);

    } catch (error) {
      console.error(
        '❌ POST /admin/fivesim-services/save:',
        {
          countryId,
          serviceId,
          code: error.code,
          message: error.message || error
        }
      );

      return res
        .status(500)
        .send(
          'Failed to save virtual number service'
        );
    }
  }
);

app.get('/admin/dev/find-product/:id', checkAdmin, async (req, res) => {
  // ✅ منع كاش المتصفح لهاي الصفحة (Dev only)
  res.setHeader('Cache-Control', 'no-store');

  try {
    const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');

    // ✅ دعم force refresh للتجربة (إذا الدالة ما بتدعمه رح تتجاهله غالبًا)
    const force = String(req.query.force || '').toLowerCase();
    const forceRefresh = (force === '1' || force === 'true' || force === 'yes');

    let list;
    try {
      list = await getCachedAPIProducts({ forceRefresh: true });
      // إذا forceRefresh=false وما بدك تجبره، استخدم الشرط التالي بدل السطر فوق:
      // list = await getCachedAPIProducts(forceRefresh ? { forceRefresh: true } : undefined);
    } catch (e) {
      // fallback إذا الدالة ما بتقبل args
      list = await getCachedAPIProducts();
    }

    if (!Array.isArray(list)) {
      return res.status(500).json({
        found: false,
        error: 'getCachedAPIProducts did not return an array',
        type: typeof list
      });
    }

    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ found: false, error: 'Invalid product id' });
    }

    const p = list.find(x => Number(x?.id) === id);
    if (!p) return res.json({ found: false, product: null });

    // ✅ Helpers
    const asStr = (v) => String(v ?? '').trim();
    const toNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const normBool = (v) => {
      const s = String(v ?? '').toLowerCase().trim();
      // only treat these as TRUE
      if (s === '1' || s === 'true' || s === 'yes' || s === 'y' || s === 'on') return true;
      if (s === '0' || s === 'false' || s === 'no' || s === 'n' || s === 'off' || s === '') return false;
      // fallback: numbers
      const n = Number(s);
      if (Number.isFinite(n)) return n === 1;
      // otherwise: unknown -> false (safer)
      return false;
    };

    // ✅ Important fields (raw + type)
    const debug = {
      id: p.id,
      name: p.name,

      is_out_of_stock: p.is_out_of_stock,
      is_out_of_stock_type: typeof p.is_out_of_stock,

      active: p.active,
      active_type: typeof p.active,

      status: p.status,
      status_type: typeof p.status,

      stock: p.stock,
      stock_type: typeof p.stock,

      max_quantity: p.max_quantity,
      max_quantity_type: typeof p.max_quantity,

      variable_quantity: p.variable_quantity,
      variable_quantity_type: typeof p.variable_quantity,

      price: p.price,
      price_type: typeof p.price
    };

    // ✅ Normalized values to catch "0" truthy problems
    const normalized = {
      is_out_of_stock_bool: normBool(p.is_out_of_stock),
      active_bool: normBool(p.active),
      variable_quantity_bool: normBool(p.variable_quantity),

      stock_num: toNum(p.stock),
      max_quantity_num: toNum(p.max_quantity),
      price_num: toNum(p.price),

      status_str: asStr(p.status).toLowerCase()
    };

    // ✅ Hypotheses: why it might be considered OOS (you can adjust rules)
    const matches = {
      by_is_out_of_stock_flag: normalized.is_out_of_stock_bool === true,

      // common patterns
      by_status_contains_oos:
        normalized.status_str.includes('out') && normalized.status_str.includes('stock'),

      by_stock_zero:
        normalized.stock_num !== null && normalized.stock_num <= 0,

      by_max_quantity_zero:
        normalized.max_quantity_num !== null && normalized.max_quantity_num <= 0
    };

    // ✅ A safe, trimmed product view (avoid accidental leaking of secrets)
    // add/remove fields حسب اللي بتحتاجه
    const safeProduct = {
      id: p.id,
      name: p.name,
      price: p.price,
      product_type: p.product_type,
      variable_quantity: p.variable_quantity,
      unit_label: p.unit_label,
      image: p.image,

      is_out_of_stock: p.is_out_of_stock,
      active: p.active,
      status: p.status,
      stock: p.stock,
      max_quantity: p.max_quantity
    };

    // ✅ Optionally allow returning the full product only if explicitly requested
    const includeFull = String(req.query.full || '').toLowerCase();
    const full = (includeFull === '1' || includeFull === 'true' || includeFull === 'yes');

    return res.json({
      found: true,
      debug,
      normalized,
      matches,
      product: full ? p : safeProduct
    });

  } catch (e) {
    console.error('❌ /admin/dev/find-product error:', e);
    return res.status(500).json({ found: false, error: e.message || 'Server error' });
  }
});

app.get('/admin/api-products/sync-ping', checkAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true, time: new Date().toISOString() });
});

// مسار لعرض صفحة تعديل منتج API معين
// GET: Edit API Product (with dynamic categories list)
app.get('/admin/api-products/edit/:id', checkAdmin, async (req, res) => {
  const productId = Number(req.params.id);

  try {
    const apiProducts = await getCachedAPIProducts();
    const selectedProduct = apiProducts.find(p => p.id === productId);
    if (!selectedProduct) return res.status(404).send("❌ Product not found in API");

    // 1) customization للمنتج
    db.query(
      "SELECT * FROM selected_api_products WHERE product_id = ? LIMIT 1",
      [productId],
      (err, rows) => {
        if (err) {
          console.error("❌ DB Error (custom):", err);
          return res.status(500).send("❌ Database Error");
        }
        const custom = rows?.[0] || {};

        // 2) جلب التصنيفات الفعّالة (الترتيب على sort_order)
        const catsSql = `
          SELECT slug, label
          FROM api_categories
          WHERE active = 1
          ORDER BY (sort_order IS NULL), sort_order ASC, label ASC
        `;
        db.query(catsSql, (err2, categories) => {
          if (err2) {
            console.error("❌ DB Error (categories):", err2);
            return res.status(500).send("❌ Database Error");
          }

          // 3) عرض الصفحة
          res.render('admin-edit-api-product', {
            product: selectedProduct,
            custom,
            categories,          // <<< مهم
            user: req.session.user
          });
        });
      }
    );
  } catch (e) {
    console.error("❌ Error in /admin/api-products/edit:", e);
    res.status(500).send("❌ Internal Server Error");
  }
});


// ✅ EDIT API PRODUCT (FULL REPLACEMENT)
// ✅ EDIT API PRODUCT (SAFE VERSION - prevents NULL unit_price)
app.post('/admin/api-products/edit/:id', checkAdmin, (req, res) => {
  const productId = req.params.id;

  const {
    custom_price,
    custom_image,
    custom_name,
    category,
    variable_quantity,
    unit_price,
    unit_quantity,
    min_quantity,
    max_quantity,
    unit_label
  } = req.body;

  // Flags
  const variableQtyFlag       = (variable_quantity === '1' || variable_quantity === 'on') ? 1 : 0;
  const player_check          = (req.body.player_check === '1' || req.body.player_check === 'on') ? 1 : 0;
  const requires_verification = (req.body.requires_verification === '1' || req.body.requires_verification === 'on') ? 1 : 0;
  const is_out_of_stock       = (req.body.is_out_of_stock === '1' || req.body.is_out_of_stock === 'on') ? 1 : 0;

  // Helpers
  const toFloat = (v) => {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    if (!s) return null;
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  };

  const toInt = (v) => {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    if (!s) return null;
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : null;
  };

  // Base values
  const priceToSave = toFloat(custom_price); // DECIMAL(10,2) nullable
  const imageToSave = (custom_image && String(custom_image).trim() !== '') ? String(custom_image).trim() : null;
  const nameToSave  = (custom_name && String(custom_name).trim() !== '') ? String(custom_name).trim() : null;

  const categoryToSave = category ? slugify(category) : null;
  const labelToSave    = (unit_label && String(unit_label).trim() !== '') ? String(unit_label).trim() : 'units';

  // Quantity-related values
  const unitPriceInput = toFloat(unit_price);      // DECIMAL(10,4) not null in DB
  const unitQtyInput   = toFloat(unit_quantity);   // nullable
  const minQtyInput    = toInt(min_quantity);
  const maxQtyInput    = toInt(max_quantity);

  // ✅ Critical: never send NULL for unit_price
  const unitPriceToSave = (variableQtyFlag === 1)
    ? (unitPriceInput ?? priceToSave ?? 0)
    : (priceToSave ?? 0);

  // Optional fields: use sane defaults
  const unitQuantityToSave = (variableQtyFlag === 1) ? (unitQtyInput ?? 1) : 1;
  const minQtyToSave       = (variableQtyFlag === 1) ? (minQtyInput ?? 1) : 1;
  const maxQtyToSave       = (variableQtyFlag === 1) ? (maxQtyInput ?? 9999) : 9999;

  const sql = `
    INSERT INTO selected_api_products (
      product_id, custom_price, custom_image, custom_name, category, active,
      is_out_of_stock, variable_quantity,
      unit_price, unit_quantity, min_quantity, max_quantity,
      player_check, unit_label, requires_verification
    )
    VALUES (?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      custom_price          = VALUES(custom_price),
      custom_image          = VALUES(custom_image),
      custom_name           = VALUES(custom_name),
      category              = VALUES(category),
      active                = TRUE,
      is_out_of_stock       = VALUES(is_out_of_stock),
      variable_quantity     = VALUES(variable_quantity),
      unit_price            = VALUES(unit_price),
      unit_quantity         = VALUES(unit_quantity),
      min_quantity          = VALUES(min_quantity),
      max_quantity          = VALUES(max_quantity),
      player_check          = VALUES(player_check),
      unit_label            = VALUES(unit_label),
      requires_verification = VALUES(requires_verification)
  `;

  const params = [
    productId,
    priceToSave,
    imageToSave,
    nameToSave,
    categoryToSave,
    is_out_of_stock,
    variableQtyFlag,
    unitPriceToSave,
    unitQuantityToSave,
    minQtyToSave,
    maxQtyToSave,
    player_check,
    labelToSave,
    requires_verification
  ];

  db.query(sql, params, (err) => {
    if (err) {
      console.error("❌ Error saving custom API product:", err);
      return res.status(500).send("❌ Error saving changes.");
    }
    res.redirect('/admin/api-products');
  });
});



app.post('/buy-fixed-product', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: "Session expired. Please log in." });
  }

  const idempotency_key = (req.body.idempotency_key || req.session.idemKey || '')
    .toString()
    .slice(0, 64)
    .trim();

  const { productId, player_id } = req.body;
  if (!productId) return res.status(400).json({ success: false, message: "Missing product ID." });

  const query = (sql, params) =>
    new Promise((resolve, reject) => {
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
    });

  async function getIdemPayload() {
    if (!idempotency_key) return null;
    const rows = await query(
      `SELECT response_json FROM idempotency_keys WHERE user_id = ? AND idem_key = ? LIMIT 1`,
      [userId, idempotency_key]
    );
    const raw = rows?.[0]?.response_json;
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  async function upsertIdemLock() {
    if (!idempotency_key) return { locked: false };
    try {
      await query(
        `INSERT INTO idempotency_keys (user_id, idem_key, response_json) VALUES (?, ?, NULL)`,
        [userId, idempotency_key]
      );
      return { locked: true };
    } catch (e) {
      const existing = await getIdemPayload();
      if (existing) return { locked: false, payload: existing };
      return { locked: false, inProgress: true };
    }
  }

  async function saveIdemPayload(payload) {
    if (!idempotency_key) return;
    await query(
      `UPDATE idempotency_keys
          SET response_json = ?
        WHERE user_id = ? AND idem_key = ?`,
      [JSON.stringify(payload), userId, idempotency_key]
    );
  }

  async function refundProviderOrder(providerOrderId) {
    if (!providerOrderId) return;
    try {
      await dailycardAPI.post('/api-keys/orders/cancel/', { id: providerOrderId });
    } catch (e) {
      console.warn("⚠️ Provider refund/cancel failed (ignored):", e?.message || e);
    }
  }

  try {
    // ✅ 0) لو فيه payload محفوظة لنفس المفتاح رجّعها فوراً
    const existingPayload = await getIdemPayload();
    if (existingPayload) return res.json(existingPayload);

    // ✅ 1) Idempotency lock
    const lock = await upsertIdemLock();
    if (lock?.payload) return res.json(lock.payload);
    if (lock?.inProgress) {
      return res.status(409).json({
        success: false,
        message: "Request already in progress. Please wait a moment and refresh."
      });
    }

    // ✅ 0.5) Fresh user
    let sessionUser = null;
    try {
      const [[freshUser]] = await promisePool.query(
        "SELECT * FROM users WHERE id = ? LIMIT 1",
        [userId]
      );
      sessionUser = freshUser || req.session.user || null;
      if (freshUser) req.session.user = freshUser;
    } catch (_) {
      sessionUser = req.session.user || null;
    }

    // ✅ 1) Fetch product
    const [product] = await query(
      `SELECT * FROM selected_api_products
       WHERE product_id = ?
         AND active = 1
         AND (variable_quantity IS NULL OR variable_quantity = 0)
       LIMIT 1`,
      [productId]
    );
    if (!product) {
      const payload = { success: false, message: "Product not found." };
      await saveIdemPayload(payload);
      return res.status(404).json(payload);
    }

    if (Number(product.is_out_of_stock) === 1) {
      const payload = { success: false, message: "Product is out of stock." };
      await saveIdemPayload(payload);
      return res.status(400).json(payload);
    }

    // ✅ 2) Base price (NO DISCOUNT)
    const rawPrice = Number(product.custom_price || product.unit_price || 0) || 0;
    const basePrice = Math.round(rawPrice * 100) / 100;

    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      const payload = { success: false, message: "Pricing error." };
      await saveIdemPayload(payload);
      return res.status(400).json(payload);
    }

    // ✅ 3) Final price = Base price (NO DISCOUNT)
    const finalPrice = basePrice;

    // ✅ 4) Player requirements
    const requiresPlayerId = Number(product.player_check) === 1;
    if (requiresPlayerId && (!player_id || player_id.trim() === "")) {
      const payload = { success: false, message: "Missing player ID." };
      await saveIdemPayload(payload);
      return res.status(400).json(payload);
    }

    if (Number(product.requires_verification) === 1) {
      const verifyRes = await verifyPlayerId(productId, player_id);
      if (!verifyRes.success) {
        const payload = { success: false, message: verifyRes.message || "Player verification failed." };
        await saveIdemPayload(payload);
        return res.status(400).json(payload);
      }
    }

    // ✅ 5) Create provider order FIRST
    const orderBody = {
      product: parseInt(productId, 10),
      ...(player_id ? { account_id: player_id } : {})
    };

    let providerOrderId = null;
    try {
      const { data: result } = await dailycardAPI.post("/api-keys/orders/create/", orderBody);
      providerOrderId = result?.id || result?.data?.id || result?.order_id || null;
    } catch (e) {
      const payload = { success: false, message: "Provider error. Please try again." };
      await saveIdemPayload(payload);
      return res.status(502).json(payload);
    }

    if (!providerOrderId) {
      const payload = { success: false, message: "Order failed at provider." };
      await saveIdemPayload(payload);
      return res.status(500).json(payload);
    }

    // ✅ 6) DB Transaction
    const conn = await promisePool.getConnection();
    let insertId = null;

    try {
      await conn.beginTransaction();

      // ✅ خصم ذري من الرصيد (NO DISCOUNT)
      const [updRes] = await conn.query(
        `UPDATE users
            SET balance = balance - ?
          WHERE id = ? AND balance >= ?`,
        [finalPrice, userId, finalPrice]
      );

      if (!updRes?.affectedRows) {
        await conn.rollback();
        await refundProviderOrder(providerOrderId);

        const payload = { success: false, message: "Insufficient balance." };
        await saveIdemPayload(payload);
        return res.status(400).json(payload);
      }

      await conn.query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'debit', ?, ?)`,
        [userId, finalPrice, `Purchase: ${product.custom_name || product.name || `API Product ${productId}`}`]
      );

      const orderDetails = requiresPlayerId ? `User ID: ${player_id}` : '';
      const [orderRes] = await conn.query(
        `INSERT INTO orders
          (userId, productName, price, purchaseDate, order_details, status, provider_order_id, provider, source${idempotency_key ? ', client_token' : ''})
         VALUES
          (?, ?, ?, NOW(), ?, 'Waiting', ?, 'dailycard', 'api'${idempotency_key ? ', ?' : ''})`,
        idempotency_key
          ? [userId, product.custom_name || product.name || `API Product ${productId}`, finalPrice, orderDetails, providerOrderId, idempotency_key]
          : [userId, product.custom_name || product.name || `API Product ${productId}`, finalPrice, orderDetails, providerOrderId]
      );

      insertId = orderRes.insertId;

      await conn.query(
        `INSERT INTO notifications (user_id, message, created_at, is_read)
         VALUES (?, ?, NOW(), 0)`,
        [userId, `✅ Your order for (${product.custom_name || product.name || `API Product ${productId}`}) was received and is being processed.`]
      );

      await conn.commit();

    } catch (e) {
      try { await conn.rollback(); } catch (_) {}
      await refundProviderOrder(providerOrderId);

      console.error("❌ buy-fixed tx error:", e);
      return res.status(500).json({ success: false, message: "Transaction failed." });
    } finally {
      conn.release();
    }

    // ✅ Post-commit
    try {
      const [[freshUserAfter]] = await promisePool.query("SELECT * FROM users WHERE id = ?", [userId]);
      if (freshUserAfter) req.session.user = freshUserAfter;
    } catch (_) {}

    // ✅ Telegram messages (NO DISCOUNT)
    try {
      const [urows] = await promisePool.query("SELECT username, telegram_chat_id FROM users WHERE id = ?", [userId]);
      const urow = urows[0];

      if (urow?.telegram_chat_id) {
        await sendTelegramMessage(
          urow.telegram_chat_id,
          `📥 <b>Your order has been received</b>\n\n🛍️ <b>Product:</b> ${product.custom_name || product.name || `API Product ${productId}`}\n💰 <b>Price:</b> ${finalPrice.toFixed(2)}$\n📌 <b>Status:</b> Processing`,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'HTML', timeoutMs: 15000 }
        );
      }

      if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
        await sendTelegramMessage(
          process.env.ADMIN_TELEGRAM_CHAT_ID,
          `🆕 New Fixed Product Order!\n👤 User: ${urow?.username}\n🎁 Product: ${product.custom_name || product.name || `API Product ${productId}`}\n💰 Price: ${finalPrice.toFixed(2)}$\n🕓 Time: ${new Date().toLocaleString('en-US', { hour12: false })}`,
          process.env.TELEGRAM_BOT_TOKEN,
          { parseMode: 'HTML', timeoutMs: 15000 }
        );
      }
    } catch (e) {
      console.warn("⚠️ Telegram error (buy-fixed):", e.message || e);
    }

    req.session.pendingOrderId = insertId;

    const okPayload = { success: true, redirectUrl: "/processing" };
    await saveIdemPayload(okPayload);
    return res.json(okPayload);

  } catch (err) {
    const rawErr = err?.response?.data || err.message || err;
    console.error("❌ Fixed Order Error:", rawErr);
    return res.status(500).json({ success: false, message: "Server error. Please try again later." });
  }
});


app.post('/admin/levels/reset', checkAdmin, async (req, res) => {
  const conn = await promisePool.getConnection();

  try {
    await conn.beginTransaction();

    // ✅ Lock آخر reset record لتفادي race condition
    const [[last]] = await conn.query(`
      SELECT created_at
      FROM level_resets
      ORDER BY id DESC
      LIMIT 1
      FOR UPDATE
    `);

    // ✅ منع كبستين خلال 24 ساعة
    if (last?.created_at) {
      const lastTime = new Date(last.created_at).getTime();
      const hours = (Date.now() - lastTime) / (1000 * 60 * 60);

      if (hours < 24) {
        await conn.rollback();
        // بدل ما تبعت نص 409 (بيبين "مش شغال") رجّعك مع رسالة
        return res.redirect('/admin/users?reset=too_soon');
      }
    }

    // ✅ سجل مين عمل reset (ولو ما في session ما بيوقع)
    const adminId = req?.session?.user?.id ?? null;

    await conn.query(
      `INSERT INTO level_resets (admin_user_id) VALUES (?)`,
      [adminId]
    );

    // ✅ Reset لكل المستخدمين (بدون ما نلمس balance)
    await conn.query(`
      UPDATE users
      SET total_spent = 0,
          level = 0,
          discount_percent = 0
    `);

    await conn.commit();

    // ✅ Redirect لصفحة موجودة (بدّلها إذا بدك)
    return res.redirect('/admin/users?reset=ok');

  } catch (e) {
    try { await conn.rollback(); } catch (_) {}
    console.error('❌ Reset levels error:', e);
    return res.status(500).send('Reset failed');
  } finally {
    conn.release();
  }
});




// =============================================
//                  apps route
// =============================================




app.get('/netflix-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Netflix'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('netflix-section', {
      user,
      products: finalProducts
    });
  });
});


app.get('/shahid-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Shahid'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('shahid-section', {
      user,
      products: finalProducts
    });
  });
});





app.get('/osn-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'osn'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('osn-section', { user, products: finalProducts });
  });
});

app.get('/primevideo', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'prime video'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('primevideo', { user, products: finalProducts });
  });
});

app.get('/Adobe_Creativity_Cloud', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Adobe Creativity Cloud'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('Adobe_Creativity_Cloud', { user, products: finalProducts });
  });
});

app.get('/disney-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Disney'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('disney-section', { user, products: finalProducts });
  });
});

app.get('/disneyhigh-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Disney High'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('disneyhigh-section', { user, products: finalProducts });
  });
});

app.get('/youtube-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Youtube premuim'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('youtube-section', { user, products: finalProducts });
  });
});

app.get('/leonardo', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Leonardo AI'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('leonardo', { user, products: finalProducts });
  });
});

app.get('/snapchat', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Snapchat'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('snapchat', { user, products: finalProducts });
  });
});

app.get('/gemini', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Gemini Pro'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('gemini', { user, products: finalProducts });
  });
});

app.get('/watchit', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Watch It'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('watchit', { user, products: finalProducts });
  });
});

app.get('/yango', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'YANGO PLAY'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('yango', { user, products: finalProducts });
  });
});


app.get('/starzplay', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Starzplay'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('starzplay', { user, products: finalProducts });
  });
});

app.get('/grammarly', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Grammarly'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('grammarly', { user, products: finalProducts });
  });
});

app.get('/dramabox', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Dramabox'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('dramabox', { user, products: finalProducts });
  });
});

app.get('/goodshort', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts'
      AND sub_category = 'GoodShort'
    ORDER BY sort_order ASC, id ASC
  `;

  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }

    const user = req.session.user || null;

    const finalProducts =
      applyDealerPricingToProducts(products, user);

    res.render('dramabox', {
      user,
      products: finalProducts
    });
  });
});


app.get('/hbo', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'HBO Max'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('hbo', { user, products: finalProducts });
  });
});

app.get('/perplexity', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Perplexity AI'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('perplexity', { user, products: finalProducts });
  });
});

app.get('/crunchyroll-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Crunchy Roll'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
   const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('crunchyroll-section', { user, products: finalProducts });
  });
});

app.get('/Claude', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Claude'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('Claude', { user, products: finalProducts });
  });
});


app.get('/capcut-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'CapCut'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('capcut-section', { user, products: finalProducts });
  });
});

app.get('/canva-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Canva'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('canva-section', { user, products: finalProducts });
  });
});

app.get('/appletv', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Apple Tv+'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('appletv', { user, products: finalProducts });
  });
});

app.get('/autodesk', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'AUTODESK'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('autodesk', { user, products: finalProducts });
  });
});

app.get('/tod', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'TOD'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('tod', { user, products: finalProducts });
  });
});


app.get('/touchvalidity', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Validity'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('touchvalidity', { user, products: finalProducts });
  });
});

app.get('/touchcredit', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Touch Credits'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('touchcredit', { user, products: finalProducts });
  });
});

app.get('/alfacredit', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Communication' AND sub_category = 'Alfa Credits'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('alfacredit', { user, products: finalProducts });
  });
});




app.get('/chatgpt-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'AI Tools' AND sub_category = 'Chatgpt'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('chatgpt-section', { user, products: finalProducts });
  });
});

app.get('/anghami-section', (req, res) => {
  const sql = `
    SELECT * FROM products
    WHERE main_category = 'Accounts' AND sub_category = 'Anghami'
    ORDER BY sort_order ASC, id ASC
  `;
  db.query(sql, [], (err, products) => {
    if (err) {
      console.error("Database error:", err);
      return res.status(500).send("Server error");
    }
    const user = req.session.user || null;
    const finalProducts = applyDealerPricingToProducts(products, user);

    res.render('anghami-section', { user, products: finalProducts });
  });
});


// 🔄 بدّل الراوت الحالي بهيدا — موحَّد مع بقية النظام


app.post('/bigolive-section', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  const rawProductId = String(req.body.productId ?? '').trim();
  const rawQuantity = String(req.body.quantity ?? '').trim();
  const playerId = String(req.body.player_id ?? '').trim();
  const rawIdemKey = String(req.body.idempotency_key || '').trim();

  const productId = Number(rawProductId);
  const qty = Number(rawQuantity);

  const validInteger = value => /^[1-9]\d*$/.test(value);

  const redirectError = error => {
    if (!Number.isSafeInteger(productId) || productId <= 0) {
      return res.redirect('/');
    }
    return res.redirect(`/api-checkout/${productId}?error=${error}`);
  };

  const query = async (sql, params = []) => {
    const [rows] = await promisePool.query(sql, params);
    return rows;
  };

  const notifyAdmin = async (orderId, message) => {
    console.error('⚠️ BIGO ADMIN ALERT:', {
      orderId,
      userId,
      message
    });

    if (!process.env.ADMIN_TELEGRAM_CHAT_ID) return;

    try {
      await sendTelegramMessage(
        process.env.ADMIN_TELEGRAM_CHAT_ID,
        `⚠️ BIGO Order Alert\n` +
        `Local Order: #${orderId || 'UNKNOWN'}\n` +
        `User ID: ${userId}\n` +
        `${message}\n\n` +
        `For uncertain outcomes, check Daily Card before retry/refund.`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    } catch (err) {
      console.error('❌ BIGO admin alert failed:', err.message);
    }
  };

  const updateIdemState = async (orderId, state, extra = {}) => {
    const result = await query(
      `UPDATE idempotency_keys
       SET response_json = ?
       WHERE user_id = ?
         AND idem_key = ?
         AND order_id = ?`,
      [
        JSON.stringify({
          state,
          productId,
          quantity: qty,
          playerId,
          ...extra
        }),
        userId,
        rawIdemKey,
        orderId
      ]
    );

    if (result.affectedRows !== 1) {
      throw new Error('Failed to update idempotency state');
    }
  };

  const providerOrderIdFrom = data =>
    data?.id ??
    data?.data?.id ??
    data?.order_id ??
    data?.data?.order_id ??
    null;

  const safeProviderMessage = data => {
    const raw = typeof data === 'string'
      ? data
      : (
          data?.message ??
          data?.detail ??
          data?.error?.message ??
          data?.error ??
          data?.data?.message ??
          ''
        );

    return typeof raw === 'string'
      ? raw
          .replace(/[\r\n\t]+/g, ' ')
          .replace(/(bearer\s+)[^\s]+/ig, '$1[REDACTED]')
          .slice(0, 200)
      : '';
  };

  const isDefiniteRejection = (data, httpStatus) => {
    if (!data || typeof data !== 'object') return false;

    if (providerOrderIdFrom(data) != null) return false;

    if (
      httpStatus != null &&
      (
        httpStatus >= 500 ||
        [408, 409, 425, 429].includes(httpStatus)
      )
    ) {
      return false;
    }

    const state = String(
      data.status ?? data.data?.status ?? ''
    ).toLowerCase();

    return data.success === false ||
      ['rejected', 'declined', 'refused'].includes(state);
  };

  let orderId = null;
  let reservationCommitted = false;

  const rejectAndRefund = async (localOrderId, reason) => {
    const conn = await promisePool.getConnection();
    let transactionOpen = false;
    let commitAttempted = false;

    try {
      await conn.beginTransaction();
      transactionOpen = true;

      const [orderRows] = await conn.query(
        `SELECT id, userId, price, status, provider_order_id
         FROM orders
         WHERE id = ? AND userId = ?
         FOR UPDATE`,
        [localOrderId, userId]
      );

      const order = orderRows[0];

      if (
        !order ||
        order.status !== 'Waiting' ||
        order.provider_order_id != null
      ) {
        throw new Error(
          'Order not eligible for automatic rejection'
        );
      }

      const [stateRows] = await conn.query(
        `SELECT response_json
         FROM idempotency_keys
         WHERE user_id = ?
           AND idem_key = ?
           AND order_id = ?
         FOR UPDATE`,
        [userId, rawIdemKey, localOrderId]
      );

      if (
        stateRows.length !== 1 ||
        JSON.parse(
          stateRows[0].response_json || '{}'
        ).state !== 'sending'
      ) {
        throw new Error(
          'Idempotency state is not sending'
        );
      }

      const refundAmount = Number(order.price);

      if (
        !Number.isFinite(refundAmount) ||
        refundAmount <= 0
      ) {
        throw new Error('Invalid refund amount');
      }

      const [updated] = await conn.query(
        `UPDATE orders
         SET status = 'Rejected'
         WHERE id = ?
           AND userId = ?
           AND status = 'Waiting'
           AND provider_order_id IS NULL`,
        [localOrderId, userId]
      );

      if (updated.affectedRows !== 1) {
        throw new Error('Reject update failed');
      }

      const [credit] = await conn.query(
        `UPDATE users
         SET balance = balance + ?
         WHERE id = ?`,
        [refundAmount, userId]
      );

      if (credit.affectedRows !== 1) {
        throw new Error('Refund balance update failed');
      }

      await conn.query(
        `INSERT INTO transactions
           (user_id, order_id, type, amount, reason)
         VALUES (?, ?, 'credit', ?, ?)`,
        [
          userId,
          localOrderId,
          refundAmount,
          `Refund: BIGO provider rejected order #${localOrderId}`
        ]
      );

      const [idemUpdate] = await conn.query(
        `UPDATE idempotency_keys
         SET response_json = ?
         WHERE user_id = ?
           AND idem_key = ?
           AND order_id = ?`,
        [
          JSON.stringify({
            state: 'rejected',
            productId,
            quantity: qty,
            playerId,
            reason: String(reason).slice(0, 160)
          }),
          userId,
          rawIdemKey,
          localOrderId
        ]
      );

      if (idemUpdate.affectedRows !== 1) {
        throw new Error(
          'Failed to save rejected idempotency state'
        );
      }

      await conn.query(
        `INSERT INTO notifications
           (user_id, message, created_at, is_read)
         VALUES (?, ?, NOW(), 0)`,
        [
          userId,
          `❌ تعذّر تنفيذ الطلب #${localOrderId} وتمت إعادة المبلغ إلى رصيدك.`
        ]
      );

      commitAttempted = true;
      await conn.commit();
      transactionOpen = false;

      return true;

    } catch (err) {
      if (transactionOpen) {
        try {
          await conn.rollback();
        } catch (rollbackErr) {
          console.error(
            '❌ BIGO refund rollback failed:',
            rollbackErr.message
          );
        }
      }

      console.error('❌ BIGO rejection/refund failed:', {
        localOrderId,
        error: err.message,
        commitAttempted
      });

      return false;

    } finally {
      conn.release();
    }
  };

  try {
    // 1) Validate inputs
    if (
      !validInteger(rawProductId) ||
      !validInteger(rawQuantity) ||
      !Number.isSafeInteger(productId) ||
      !Number.isSafeInteger(qty)
    ) {
      return redirectError('invalid_quantity');
    }

    if (!/^[a-zA-Z0-9_-]{16,64}$/.test(rawIdemKey)) {
      return redirectError('server');
    }

    if (playerId.length > 255) {
      return redirectError('missing_player');
    }

    // 2) Product settings
    const products = await query(
      `SELECT *
       FROM selected_api_products
       WHERE product_id = ?
         AND active = 1
       LIMIT 1`,
      [productId]
    );

    const product = products[0];

    if (!product) {
      return redirectError('notfound');
    }

    if (Number(product.is_out_of_stock) === 1) {
      return redirectError('out_of_stock');
    }

    // Preserve original BIGO pricing: unit_price
    const unitQty = Number(product.unit_quantity ?? 1);
    const unitPrice = Number(product.unit_price ?? 0);
    const minQty = Number(product.min_quantity ?? 1);
    const maxQty = Number(product.max_quantity ?? 999999);

    if (
      !Number.isSafeInteger(unitQty) ||
      unitQty <= 0 ||
      !Number.isFinite(unitPrice) ||
      unitPrice <= 0 ||
      !Number.isSafeInteger(minQty) ||
      !Number.isSafeInteger(maxQty) ||
      qty < minQty ||
      qty > maxQty
    ) {
      return redirectError('invalid_quantity');
    }

    // 3) Player ID
    const requiresPlayerId =
      Number(product.player_check) === 1;

    const requiresVerification =
      Number(product.requires_verification) === 1;

    if (
      (requiresPlayerId || requiresVerification) &&
      !playerId
    ) {
      return redirectError('missing_player');
    }

    if (requiresVerification) {
      let verifyRes;

      try {
        verifyRes = await verifyPlayerId(
          productId,
          playerId
        );
      } catch (err) {
        console.error(
          '❌ BIGO verification error:',
          err.message
        );
        return redirectError('verify');
      }

      if (!verifyRes?.success) {
        return res.redirect(
          `/api-checkout/${productId}?error=verify&msg=${encodeURIComponent(
            verifyRes?.message || 'Verification failed'
          )}`
        );
      }
    }

    // 4) Calculate price - NO DISCOUNT
    const totalCents = Math.round(
      (qty * unitPrice * 100) / unitQty
    );

    if (
      !Number.isSafeInteger(totalCents) ||
      totalCents <= 0
    ) {
      return redirectError('pricing');
    }

    const total = totalCents / 100;

    const productName =
      product.custom_name ||
      `BIGO Product ${productId}`;

    const orderDetails = playerId
      ? `User ID: ${playerId}, Quantity: ${qty}`
      : `Quantity: ${qty}`;

    // 5) Atomic balance debit + local order
    const conn = await promisePool.getConnection();

    let transactionOpen = false;
    let commitAttempted = false;
    let duplicate = false;

    try {
      await conn.beginTransaction();
      transactionOpen = true;

      try {
        await conn.query(
          `INSERT INTO idempotency_keys
             (user_id, idem_key, response_json)
           VALUES (?, ?, ?)`,
          [
            userId,
            rawIdemKey,
            JSON.stringify({
              state: 'reserved',
              productId,
              quantity: qty,
              playerId
            })
          ]
        );

      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') {
          throw err;
        }

        const [existingRows] = await conn.query(
          `SELECT order_id, response_json
           FROM idempotency_keys
           WHERE user_id = ?
             AND idem_key = ?
           LIMIT 1`,
          [userId, rawIdemKey]
        );

        const existing = existingRows[0];

        if (!existing) {
          throw new Error(
            'Duplicate key without existing record'
          );
        }

        let payload = {};

        try {
          payload = JSON.parse(
            existing.response_json || '{}'
          );
        } catch (_) {}

        if (
          payload.productId !== productId ||
          payload.quantity !== qty ||
          payload.playerId !== playerId
        ) {
          await conn.rollback();
          transactionOpen = false;
          return redirectError('server');
        }

        orderId = existing.order_id;
        duplicate = true;
      }

      if (!duplicate) {
        const [debit] = await conn.query(
          `UPDATE users
           SET balance = balance - ?
           WHERE id = ?
             AND balance >= ?`,
          [total, userId, total]
        );

        if (debit.affectedRows !== 1) {
          await conn.rollback();
          transactionOpen = false;
          return redirectError('balance');
        }

        const [orderResult] = await conn.query(
          `INSERT INTO orders
            (
              userId,
              productName,
              price,
              purchaseDate,
              order_details,
              status,
              provider_order_id,
              provider,
              source,
              client_token
            )
           VALUES
            (?, ?, ?, NOW(), ?, 'Waiting',
             NULL, 'dailycard', 'api', ?)`,
          [
            userId,
            productName,
            total,
            orderDetails,
            rawIdemKey
          ]
        );

        orderId = orderResult.insertId;

        await conn.query(
          `INSERT INTO transactions
             (user_id, order_id, type, amount, reason)
           VALUES (?, ?, 'debit', ?, ?)`,
          [
            userId,
            orderId,
            total,
            `Purchase: ${productName}`
          ]
        );

        const [idemUpdate] = await conn.query(
          `UPDATE idempotency_keys
           SET order_id = ?
           WHERE user_id = ?
             AND idem_key = ?`,
          [orderId, userId, rawIdemKey]
        );

        if (idemUpdate.affectedRows !== 1) {
          throw new Error(
            'Failed to link idempotency key to order'
          );
        }

        await conn.query(
          `INSERT INTO notifications
             (user_id, message, created_at, is_read)
           VALUES (?, ?, NOW(), 0)`,
          [
            userId,
            `✅ تم تسجيل طلبك (${productName}) رقم #${orderId}. سيتم معالجته قريبًا.`
          ]
        );
      }

      commitAttempted = true;
      await conn.commit();
      transactionOpen = false;
      reservationCommitted = true;

    } catch (err) {
      if (transactionOpen) {
        try {
          await conn.rollback();
        } catch (rollbackErr) {
          console.error(
            '❌ BIGO rollback error:',
            rollbackErr
          );
        }
      }

      console.error(
        '❌ BIGO reservation error:',
        err
      );

      if (commitAttempted) {
        await notifyAdmin(
          orderId,
          'Database COMMIT outcome uncertain. Check order, balance and transaction.'
        );
        return res.redirect('/processing');
      }

      return redirectError('server');

    } finally {
      conn.release();
    }

    req.session.pendingOrderId = orderId || null;

    // Duplicate: no new debit or provider request
    if (duplicate) {
      return res.redirect('/processing');
    }

    // 6) Mark sending BEFORE provider request
    try {
      await updateIdemState(
        orderId,
        'sending'
      );
    } catch (err) {
      await notifyAdmin(
        orderId,
        `Could not save sending state: ${err.message}`
      );

      return res.redirect('/processing');
    }

    // 7) Create Daily Card order ONCE
    let providerOrderId = null;
    let responseData = null;
    let providerError = null;
    let providerHttpStatus = null;

    try {
      const orderBody = {
        product: productId,
        quantity: qty,
        ...(playerId
          ? { account_id: playerId }
          : {})
      };

      const response = await dailycardAPI.post(
        '/api-keys/orders/create/',
        orderBody
      );

      responseData = response.data;
      providerHttpStatus = response.status ?? null;
      providerOrderId =
        providerOrderIdFrom(responseData);

   
} catch (err) {
  providerError = err;
  responseData = err?.response?.data ?? null;
  providerHttpStatus = err?.response?.status ?? null;
  providerOrderId = providerOrderIdFrom(responseData);

  // Detailed provider diagnostics - Railway Logs only
  console.error('❌ DAILY CARD API ERROR:', {
    localOrderId: orderId,
    httpStatus: providerHttpStatus,
    axiosCode: err?.code ?? null,
    message: err?.message ?? null,
    providerMessage: safeProviderMessage(responseData),
    responseData: responseData
  });
}


    if (
      providerOrderId == null ||
      String(providerOrderId).trim() === ''
    ) {
      const reason =
        safeProviderMessage(responseData);

      const errorCode = String(
        providerError?.code ||
        providerError?.message ||
        'NO_ORDER_ID'
      ).slice(0, 100);

      const definite =
        isDefiniteRejection(
          responseData,
          providerHttpStatus
        );

      console.error(
        '⚠️ BIGO Daily Card response:',
        {
          localOrderId: orderId,
          httpStatus: providerHttpStatus,
          errorCode,
          providerMessage:
            reason || '(not supplied)',
          classification: definite
            ? 'EXPLICIT_REJECTION'
            : 'UNKNOWN'
        }
      );

      if (definite) {
        const refunded =
          await rejectAndRefund(
            orderId,
            reason || errorCode
          );

        if (refunded) {
          await notifyAdmin(
            orderId,
            `REJECTED + REFUNDED | HTTP ${providerHttpStatus ?? 'N/A'} | ` +
            `Reason: ${reason || errorCode}`
          );
        } else {
          await notifyAdmin(
            orderId,
            `REJECTION detected but local refund outcome NOT confirmed. ` +
            `Check DB before any manual action. ` +
            `Reason: ${reason || errorCode}`
          );
        }

      } else {
        try {
          await updateIdemState(
            orderId,
            'unknown',
            {
              error: errorCode,
              httpStatus:
                providerHttpStatus,
              providerMessage: reason
            }
          );
        } catch (saveErr) {
          console.error(
            '❌ BIGO unknown state save failed:',
            orderId,
            saveErr.message
          );
        }

        await notifyAdmin(
          orderId,
          `Daily Card outcome UNKNOWN | ` +
          `HTTP ${providerHttpStatus ?? 'N/A'} | ` +
          `Code ${errorCode} | ` +
          `Reason: ${reason || 'Not supplied'}`
        );
      }

      return res.redirect('/processing');
    }

    providerOrderId =
      String(providerOrderId).trim();

    // 8) Save provider ID and state atomically
    const conn2 =
      await promisePool.getConnection();

    let providerTransactionOpen = false;
    let providerSaved = false;

    try {
      await conn2.beginTransaction();
      providerTransactionOpen = true;

      const [orderUpdate] =
        await conn2.query(
          `UPDATE orders
           SET provider_order_id = ?
           WHERE id = ?
             AND userId = ?`,
          [
            providerOrderId,
            orderId,
            userId
          ]
        );

      if (orderUpdate.affectedRows !== 1) {
        throw new Error(
          'Local order not found'
        );
      }

      const [stateUpdate] =
        await conn2.query(
          `UPDATE idempotency_keys
           SET response_json = ?
           WHERE user_id = ?
             AND idem_key = ?
             AND order_id = ?`,
          [
            JSON.stringify({
              state: 'submitted',
              productId,
              quantity: qty,
              playerId,
              providerOrderId
            }),
            userId,
            rawIdemKey,
            orderId
          ]
        );

      if (stateUpdate.affectedRows !== 1) {
        throw new Error(
          'Idempotency record not found'
        );
      }

      await conn2.commit();
      providerTransactionOpen = false;
      providerSaved = true;

    } catch (err) {
      if (providerTransactionOpen) {
        try {
          await conn2.rollback();
        } catch (_) {}
      }

      await notifyAdmin(
        orderId,
        `Provider order CREATED (#${providerOrderId}), ` +
        `but local save failed or is uncertain: ${err.message}`
      );

    } finally {
      conn2.release();
    }

    if (!providerSaved) {
      return res.redirect('/processing');
    }

    // 9) Refresh user session
    let freshUser = null;

    try {
      const users = await query(
        'SELECT * FROM users WHERE id = ? LIMIT 1',
        [userId]
      );

      freshUser = users[0] || null;

      if (freshUser) {
        req.session.user = freshUser;
      }

    } catch (err) {
      console.warn(
        '⚠️ BIGO session refresh error:',
        err.message
      );
    }

    // 10) Telegram notifications
    try {
      const userRow =
        freshUser || req.session.user;

      if (userRow?.telegram_chat_id) {
        await sendTelegramMessage(
          userRow.telegram_chat_id,
          `📥 <b>تم استلام طلبك</b>\n\n` +
          `🛍️ <b>المنتج:</b> ${productName}\n` +
          `🔢 <b>الكمية:</b> ${qty}\n` +
          `💰 <b>السعر:</b> ${total.toFixed(2)}$\n` +
          `📌 <b>الحالة:</b> جاري المعالجة`,
          process.env.TELEGRAM_BOT_TOKEN,
          {
            parseMode: 'HTML',
            timeoutMs: 15000
          }
        );
      }

      if (
        process.env.ADMIN_TELEGRAM_CHAT_ID
      ) {
        await sendTelegramMessage(
          process.env.ADMIN_TELEGRAM_CHAT_ID,
          `🆕 <b>طلب BIGO جديد!</b>\n` +
          `🧾 <b>رقم الطلب:</b> #${orderId}\n` +
          `🔗 <b>Daily Card ID:</b> ${providerOrderId}\n` +
          `👤 <b>الزبون:</b> ${userRow?.username || userId}\n` +
          `🎁 <b>المنتج:</b> ${productName}\n` +
          `📦 <b>الكمية:</b> ${qty}\n` +
          `💰 <b>السعر:</b> ${total.toFixed(2)}$\n` +
          `🕓 <b>الوقت:</b> ${new Date().toLocaleString('en-US', { hour12: false })}`,
          process.env.TELEGRAM_BOT_TOKEN,
          {
            parseMode: 'HTML',
            timeoutMs: 15000
          }
        );
      }

    } catch (err) {
      console.warn(
        '⚠️ BIGO Telegram error:',
        err.message || err
      );
    }

    // 11) Processing page
    return res.redirect('/processing');

  } catch (err) {
    console.error(
      '❌ BIGO Order Error:',
      err?.response?.data ||
      err.message ||
      err
    );

    if (
      reservationCommitted ||
      orderId
    ) {
      await notifyAdmin(
        orderId,
        `Unexpected error after reservation: ${err.message}`
      );

      req.session.pendingOrderId = orderId;
      return res.redirect('/processing');
    }

    return redirectError('server');
  }
});





app.post('/likee-section', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  // مفتاح عدم التكرار من الواجهة أو من السيشن
  const rawIdemKey = req.body.idempotency_key || req.session.idemKey || '';
  const { productId, quantity, player_id } = req.body;

  const query = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  try {
    // 0) Idempotency
    if (rawIdemKey) {
      try {
        await query(
          `INSERT INTO idempotency_keys (user_id, idem_key) VALUES (?, ?)`,
          [userId, String(rawIdemKey).slice(0, 64)]
        );
      } catch (e) {
        // مكرر → لا خصم ولا طلب جديد
        req.session.pendingOrderId = req.session.pendingOrderId || null;
        return res.redirect('/processing');
      }
    }

    // 1) جلب المنتج المفعّل
    const [product] = await query(
      `SELECT * FROM selected_api_products WHERE product_id = ? AND active = 1`,
      [productId]
    );
    if (!product) return res.redirect(`/api-checkout/${productId}?error=notfound`);

    // 2) Out of Stock
    if (Number(product.is_out_of_stock) === 1) {
      return res.redirect(`/api-checkout/${productId}?error=out_of_stock`);
    }

    // 3) أرقام وضوابط الكمية
    const qty       = parseInt(quantity, 10);
    const unitQty   = Math.max(1, parseInt(product.unit_quantity ?? 1, 10));
    const unitPrice = Number(product.unit_price) || 0;
    const minQty    = Math.max(1, parseInt(product.min_quantity ?? 1, 10));
    const maxQty    = Math.max(minQty, parseInt(product.max_quantity ?? 999999, 10));

    if (!Number.isFinite(qty) || qty < minQty || qty > maxQty || unitQty <= 0 || unitPrice <= 0) {
      return res.redirect(`/api-checkout/${productId}?error=invalid_quantity`);
    }

    // 3.1) Player ID مطلوب إذا player_check=1 حتى لو ما في Verify خارجي
    const requiresPlayerId = Number(product.player_check) === 1;
    if (requiresPlayerId && (!player_id || player_id.trim() === "")) {
      return res.redirect(`/api-checkout/${productId}?error=missing_player`);
    }

    // 3.2) تحقق خارجي إذا مطلوب
    if (Number(product.requires_verification) === 1) {
      const verifyRes = await verifyPlayerId(productId, player_id);
      if (!verifyRes.success) {
        return res.redirect(`/api-checkout/${productId}?error=verify&msg=${encodeURIComponent(verifyRes.message || "Verification failed")}`);
      }
    }

    // 4) التسعير الدقيق بالسنتات (موحّد مع باقي المسارات)
    // totalCents = round(qty * unitPrice * 100 / unitQty)
    const totalCents = Math.round((qty * unitPrice * 100) / unitQty);
    if (!Number.isFinite(totalCents) || totalCents <= 0) {
      return res.redirect(`/api-checkout/${productId}?error=pricing`);
    }
    const total = totalCents / 100;

    // 5) خصم ذري يمنع السباق/التكرار
    const upd = await query(
      `UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`,
      [total, userId, total]
    );
    if (!upd?.affectedRows) {
      return res.redirect(`/api-checkout/${productId}?error=balance`);
    }

    // 6) تسجيل معاملة الخصم
    await query(
      `INSERT INTO transactions (user_id, type, amount, reason)
       VALUES (?, 'debit', ?, ?)`,
      [userId, total, `Purchase: ${product.custom_name || `Likee Product ${productId}`}`]
    );

    // 7) إنشاء الطلب عند المزوّد
    const orderBody = {
      product: Number(productId),
      quantity: qty,
      ...(player_id ? { account_id: player_id } : {})
    };

    let providerOrderId = null;
    try {
      const { data: result } = await dailycardAPI.post('/api-keys/orders/create/', orderBody);
      providerOrderId = result?.id || result?.data?.id || result?.order_id || null;
    } catch (e) {
      // فشل شبكة/مزود → Refund فوري
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Likee Product ${productId}`} (provider error)`]
      );
      return res.redirect(`/api-checkout/${productId}?error=network`);
    }

    if (!providerOrderId) {
      // فشل بدون ID → Refund
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Likee Product ${productId}`}`]
      );
      return res.redirect(`/api-checkout/${productId}?error=order_failed`);
    }

    // 8) حفظ الطلب داخليًا (+ client_token لو موجود)
    const orderDetails = player_id
      ? `User ID: ${player_id}, Quantity: ${qty}`
      : `Quantity: ${qty}`;

    const insertSql = `
      INSERT INTO orders
        (userId, productName, price, purchaseDate, order_details, status, provider_order_id, provider, source${rawIdemKey ? ', client_token' : ''})
      VALUES
        (?, ?, ?, NOW(), ?, 'Waiting', ?, 'dailycard', 'api'${rawIdemKey ? ', ?' : ''})
    `;
    const insertParams = [
      userId,
      product.custom_name || `Likee Product ${productId}`,
      total,
      orderDetails,
      providerOrderId
    ];
    if (rawIdemKey) insertParams.push(String(rawIdemKey).slice(0, 64));

    const insertRes = await query(insertSql, insertParams);
    const orderId = insertRes?.insertId ?? insertRes?.[0]?.insertId ?? null;

    // 9) إشعارات داخلية + تيليغرام
    await query(
      `INSERT INTO notifications (user_id, message, created_at, is_read)
       VALUES (?, ?, NOW(), 0)`,
      [userId, `✅ تم استلام طلبك (${product.custom_name || `Likee Product ${productId}`}) بنجاح. سيتم معالجته قريبًا.`]
    );

    const [userRow] = await query(
      `SELECT username, telegram_chat_id FROM users WHERE id = ?`,
      [userId]
    );

    if (userRow?.telegram_chat_id) {
      await sendTelegramMessage(
        userRow.telegram_chat_id,
        `📥 <b>تم استلام طلبك</b>\n\n🛍️ <b>المنتج:</b> ${product.custom_name || `Likee Product ${productId}`}\n🔢 <b>الكمية:</b> ${qty}\n💰 <b>السعر:</b> ${total}$\n📌 <b>الحالة:</b> جاري المعالجة`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }
    if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
      await sendTelegramMessage(
        process.env.ADMIN_TELEGRAM_CHAT_ID,
        `🆕 طلب Likee جديد!\n👤 الزبون: ${userRow?.username}\n🎁 المنتج: ${product.custom_name || `Likee Product ${productId}`}\n📦 الكمية: ${qty}\n💰 السعر: ${total}$\n🕓 الوقت: ${new Date().toLocaleString('en-US', { hour12: false })}`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }

    // 10) تجربة موحّدة
    req.session.pendingOrderId = orderId;
    return res.redirect('/processing');

  } catch (error) {
    console.error("❌ Likee Order Error:", error?.response?.data || error.message || error);
    return res.redirect(`/api-checkout/${productId}?error=server`);
  }
});


app.get('/likee-section', async (req, res) => {
  const query = (sql, params) =>
    new Promise((resolve, reject) => {
      db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });

  try {
    const selectedSql = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'Likee Live'";
    const selectedProducts = await query(selectedSql);
    const selectedMap = new Map(selectedProducts.map(p => [parseInt(p.product_id), p]));

   const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');


    const apiProducts = await getCachedAPIProducts();


    const finalProducts = apiProducts
      .filter(p => selectedMap.has(p.id))
      .map(p => {
        const custom = selectedMap.get(p.id);
        return {
          id: p.id,
          name: custom.custom_name || p.name,
          image: custom.custom_image || p.image || '/images/default-product.png',
          price: custom.custom_price ? parseFloat(custom.custom_price) : parseFloat(p.price),
          variable_quantity: custom.variable_quantity === 1,
          requires_player_id: p.player_check ? 1 : 0
        };
      });

    res.render('likee-section', {
      user: req.session.user,
      products: finalProducts
    });

  } catch (error) {
    console.error("❌ Error in /likee-section:", error.response?.data || error.message);
    res.status(500).send("Failed to load Likee section.");
  }
});




app.post('/soulchill-section', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  // مفتاح عدم التكرار من الواجهة أو من السيشن
  const rawIdemKey = req.body.idempotency_key || req.session.idemKey || '';
  const { productId, quantity, player_id } = req.body;

  const query = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
    );

  try {
    // 0) Idempotency
    if (rawIdemKey) {
      try {
        await query(
          `INSERT INTO idempotency_keys (user_id, idem_key) VALUES (?, ?)`,
          [userId, String(rawIdemKey).slice(0, 64)]
        );
      } catch (e) {
        // مكرر → لا خصم ولا طلب جديد
        req.session.pendingOrderId = req.session.pendingOrderId || null;
        return res.redirect('/processing');
      }
    }

    // 1) إعدادات المنتج (لازم يكون مفعّل)
    const [product] = await query(
      `SELECT * FROM selected_api_products WHERE product_id = ? AND active = 1`,
      [productId]
    );
    if (!product) return res.redirect(`/api-checkout/${productId}?error=notfound`);

    // منع الشراء إذا Out of Stock
    if (Number(product.is_out_of_stock) === 1) {
      return res.redirect(`/api-checkout/${productId}?error=out_of_stock`);
    }

    // 2) أرقام وضوابط الكمية
    const qty       = parseInt(quantity, 10);
    const unitQty   = Math.max(1, parseInt(product.unit_quantity ?? 1, 10));
    const unitPrice = Number(product.unit_price) || 0;
    const minQty    = Math.max(1, parseInt(product.min_quantity ?? 1, 10));
    const maxQty    = Math.max(minQty, parseInt(product.max_quantity ?? 999999, 10));

    if (!Number.isFinite(qty) || qty < minQty || qty > maxQty || unitQty <= 0 || unitPrice <= 0) {
      return res.redirect(`/api-checkout/${productId}?error=invalid_quantity`);
    }

    // 2.1) Player ID مطلوب إذا player_check=1 حتى لو ما في Verify خارجي
    const requiresPlayerId = Number(product.player_check) === 1;
    if (requiresPlayerId && (!player_id || player_id.trim() === "")) {
      return res.redirect(`/api-checkout/${productId}?error=missing_player`);
    }

    // 2.2) التحقق الخارجي إذا مطلوب
    if (Number(product.requires_verification) === 1) {
      const verifyRes = await verifyPlayerId(productId, player_id);
      if (!verifyRes.success) {
        return res.redirect(
          `/api-checkout/${productId}?error=verify&msg=${encodeURIComponent(verifyRes.message || "Verification failed")}`
        );
      }
    }

    // 3) التسعير الدقيق بالسنتات (موحّد مع باقي المسارات)
    // totalCents = round(qty * unitPrice * 100 / unitQty)
    const totalCents = Math.round((qty * unitPrice * 100) / unitQty);
    if (!Number.isFinite(totalCents) || totalCents <= 0) {
      return res.redirect(`/api-checkout/${productId}?error=pricing`);
    }
    const total = totalCents / 100;

    // 4) خصم ذري يمنع السباق/التكرار
    const upd = await query(
      `UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`,
      [total, userId, total]
    );
    if (!upd?.affectedRows) {
      return res.redirect(`/api-checkout/${productId}?error=balance`);
    }

    // 5) تسجيل معاملة الخصم
    await query(
      `INSERT INTO transactions (user_id, type, amount, reason)
       VALUES (?, 'debit', ?, ?)`,
      [userId, total, `Purchase: ${product.custom_name || `Soulchill Product ${productId}`}`]
    );

    // 6) الطلب عند المزوّد (المسار الرسمي)
    const orderBody = {
      product: Number(productId),
      quantity: qty,
      ...(player_id ? { account_id: player_id } : {})
    };

    let providerOrderId = null;
    try {
      const { data: result } = await dailycardAPI.post('/api-keys/orders/create/', orderBody);
      providerOrderId = result?.id || result?.data?.id || result?.order_id || null;
    } catch (e) {
      // فشل شبكة/مزود → Refund فوري
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Soulchill Product ${productId}`} (provider error)`]
      );
      return res.redirect(`/api-checkout/${productId}?error=network`);
    }

    if (!providerOrderId) {
      // فشل بدون ID → Refund
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Soulchill Product ${productId}`}`]
      );
      return res.redirect(`/api-checkout/${productId}?error=order_failed`);
    }

    // 7) حفظ الطلب داخليًا (+ client_token لو موجود)
    const orderDetails = player_id
      ? `User ID: ${player_id}, Quantity: ${qty}`
      : `Quantity: ${qty}`;

    const insertSql = `
      INSERT INTO orders
        (userId, productName, price, purchaseDate, order_details, status, provider_order_id, provider, source${rawIdemKey ? ', client_token' : ''})
      VALUES
        (?, ?, ?, NOW(), ?, 'Waiting', ?, 'dailycard', 'api'${rawIdemKey ? ', ?' : ''})
    `;
    const insertParams = [
      userId,
      product.custom_name || `Soulchill Product ${productId}`,
      total,
      orderDetails,
      providerOrderId
    ];
    if (rawIdemKey) insertParams.push(String(rawIdemKey).slice(0, 64));

    const insertRes = await query(insertSql, insertParams);
    const orderId = insertRes?.insertId ?? insertRes?.[0]?.insertId ?? null;

    // 8) إشعارات
    await query(
      `INSERT INTO notifications (user_id, message, created_at, is_read)
       VALUES (?, ?, NOW(), 0)`,
      [userId, `✅ تم استلام طلبك (${product.custom_name || `Soulchill Product ${productId}`}) بنجاح. سيتم معالجته قريبًا.`]
    );

    const [userRow] = await query(
      `SELECT username, telegram_chat_id FROM users WHERE id = ?`,
      [userId]
    );

    if (userRow?.telegram_chat_id) {
      await sendTelegramMessage(
        userRow.telegram_chat_id,
        `📥 <b>تم استلام طلبك</b>\n\n🛍️ <b>المنتج:</b> ${product.custom_name || `Soulchill Product ${productId}`}\n🔢 <b>الكمية:</b> ${qty}\n💰 <b>السعر:</b> ${total}$\n📌 <b>الحالة:</b> جاري المعالجة`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }
    if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
      await sendTelegramMessage(
        process.env.ADMIN_TELEGRAM_CHAT_ID,
        `🆕 طلب Soulchill جديد!\n👤 الزبون: ${userRow?.username}\n🎁 المنتج: ${product.custom_name || `Soulchill Product ${productId}`}\n📦 الكمية: ${qty}\n💰 السعر: ${total}$\n🕓 الوقت: ${new Date().toLocaleString('en-US', { hour12: false })}`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }

    // 9) تجربة موحّدة
    req.session.pendingOrderId = orderId;
    return res.redirect('/processing');

  } catch (error) {
    console.error("❌ Soulchill Order Error:", error?.response?.data || error.message || error);
    return res.redirect(`/api-checkout/${productId}?error=server`);
  }
});


app.get('/soulchill-section', async (req, res) => {
  const query = (sql, params) =>
    new Promise((resolve, reject) => {
      db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });

  try {
    const selectedSql = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'soulchill'";
    const selectedProducts = await query(selectedSql);
    const selectedMap = new Map(selectedProducts.map(p => [parseInt(p.product_id), p]));

   const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');


    const apiProducts = await getCachedAPIProducts();


    const finalProducts = apiProducts
      .filter(p => selectedMap.has(p.id))
      .map(p => {
        const custom = selectedMap.get(p.id);
        return {
          id: p.id,
          name: custom.custom_name || p.name,
          image: custom.custom_image || p.image || '/images/default-product.png',
          price: custom.custom_price ? parseFloat(custom.custom_price) : parseFloat(p.price),
          variable_quantity: custom.variable_quantity === 1,
          requires_player_id: p.player_check ? 1 : 0
        };
      });

    res.render('soulchill-section', {
      user: req.session.user,
      products: finalProducts
    });

  } catch (error) {
    console.error("❌ Error in /soulchill-section:", error.response?.data || error.message);
    res.status(500).send("Failed to load Soul Chill section.");
  }
});



app.post('/hiyachat-section', checkAuth, async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.redirect('/login?error=session');

  // مفتاح عدم التكرار من الواجهة أو السيشن
  const rawIdemKey = req.body.idempotency_key || req.session.idemKey || '';
  const { productId, quantity, player_id } = req.body;

  const query = (sql, params=[]) =>
    new Promise((resolve, reject) =>
      db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows))
    );

  try {
    // 0) Idempotency
    if (rawIdemKey) {
      try {
        await query(
          `INSERT INTO idempotency_keys (user_id, idem_key) VALUES (?, ?)`,
          [userId, String(rawIdemKey).slice(0, 64)]
        );
      } catch (e) {
        // مكرر → لا خصم ولا طلب جديد
        req.session.pendingOrderId = req.session.pendingOrderId || null;
        return res.redirect('/processing');
      }
    }

    // 1) المنتج مفعّل
    const [product] = await query(
      `SELECT * FROM selected_api_products WHERE product_id = ? AND active = 1`,
      [productId]
    );
    if (!product) return res.redirect(`/api-checkout/${productId}?error=notfound`);

    // 2) Out of Stock
    if (Number(product.is_out_of_stock) === 1) {
      return res.redirect(`/api-checkout/${productId}?error=out_of_stock`);
    }

    // 3) تحقق ومدى الكمية
    const qty       = parseInt(quantity, 10);
    const unitQty   = Math.max(1, parseInt(product.unit_quantity ?? 1, 10));
    const unitPrice = Number(product.unit_price) || 0;
    const minQty    = Math.max(1, parseInt(product.min_quantity ?? 1, 10));
    const maxQty    = Math.max(minQty, parseInt(product.max_quantity ?? 999999, 10));
    if (!Number.isFinite(qty) || qty < minQty || qty > maxQty) {
      return res.redirect(`/api-checkout/${productId}?error=invalid_quantity`);
    }

    // 3.1) Player ID مطلوب إذا player_check=1 حتى لو ما في Verify خارجي
    const requiresPlayerId = Number(product.player_check) === 1;
    if (requiresPlayerId && (!player_id || player_id.trim() === "")) {
      return res.redirect(`/api-checkout/${productId}?error=missing_player`);
    }

    // 3.2) التحقق الخارجي إذا مطلوب
    if (Number(product.requires_verification) === 1) {
      const verifyRes = await verifyPlayerId(productId, player_id);
      if (!verifyRes.success) {
        return res.redirect(`/api-checkout/${productId}?error=verify&msg=${encodeURIComponent(verifyRes.message || "Verification failed")}`);
      }
    }

    // 4) التسعير الدقيق بالسنتات (موحّد مع راوت الكمية)
    // بدلاً من ceil(blocks) نعتمد التقريب للسنتات:
    // totalCents = round(qty * unitPrice * 100 / unitQty)
    const totalCents = Math.round((qty * unitPrice * 100) / unitQty);
    if (!Number.isFinite(totalCents) || totalCents <= 0) {
      return res.redirect(`/api-checkout/${productId}?error=pricing`);
    }
    const total = totalCents / 100;

    // 5) خصم ذري يمنع السباق/التكرار
    const upd = await query(
      `UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`,
      [total, userId, total]
    );
    if (!upd?.affectedRows) {
      return res.redirect(`/api-checkout/${productId}?error=balance`);
    }

    // 6) تسجيل الخصم
    await query(
      `INSERT INTO transactions (user_id, type, amount, reason)
       VALUES (?, 'debit', ?, ?)`,
      [userId, total, `Purchase: ${product.custom_name || `Hiyachat Product ${productId}`}`]
    );

    // 7) إنشاء الطلب عند المزوّد
    const orderBody = {
      product: Number(productId),
      quantity: qty,
      ...(player_id ? { account_id: player_id } : {})
    };

    let providerOrderId = null;
    try {
      const { data: result } = await dailycardAPI.post('/api-keys/orders/create/', orderBody);
      providerOrderId = result?.id || result?.data?.id || result?.order_id || null;
    } catch (e) {
      // فشل شبكة/مزود → Refund فوري
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Hiyachat Product ${productId}`} (provider error)`]
      );
      return res.redirect(`/api-checkout/${productId}?error=network`);
    }

    if (!providerOrderId) {
      // فشل بدون ID → Refund
      await query(`UPDATE users SET balance = balance + ? WHERE id = ?`, [total, userId]);
      await query(
        `INSERT INTO transactions (user_id, type, amount, reason)
         VALUES (?, 'credit', ?, ?)`,
        [userId, total, `Refund: ${product.custom_name || `Hiyachat Product ${productId}`}`]
      );
      return res.redirect(`/api-checkout/${productId}?error=order_failed`);
    }

    // 8) حفظ الطلب داخليًا (+ client_token لو موجود)
    const orderDetails = player_id
      ? `User ID: ${player_id}, Quantity: ${qty}`
      : `Quantity: ${qty}`;

    const insertSql = `
      INSERT INTO orders
        (userId, productName, price, purchaseDate, order_details, status, provider_order_id, provider, source${rawIdemKey ? ', client_token' : ''})
      VALUES
        (?, ?, ?, NOW(), ?, 'Waiting', ?, 'dailycard', 'api'${rawIdemKey ? ', ?' : ''})
    `;
    const insertParams = [
      userId,
      product.custom_name || `Hiyachat Product ${productId}`,
      total,
      orderDetails,
      providerOrderId
    ];
    if (rawIdemKey) insertParams.push(String(rawIdemKey).slice(0, 64));

    const insertRes = await query(insertSql, insertParams);
    const orderId = insertRes?.insertId ?? insertRes?.[0]?.insertId ?? null;

    // 9) إشعارات
    await query(
      `INSERT INTO notifications (user_id, message, created_at, is_read)
       VALUES (?, ?, NOW(), 0)`,
      [userId, `✅ تم استلام طلبك (${product.custom_name || `Hiyachat Product ${productId}`}) بنجاح. سيتم معالجته قريبًا.`]
    );

    // تيليغرام
    const [userRow] = await query(`SELECT username, telegram_chat_id FROM users WHERE id = ?`, [userId]);
    if (userRow?.telegram_chat_id) {
      await sendTelegramMessage(
        userRow.telegram_chat_id,
        `📥 <b>تم استلام طلبك</b>\n\n🛍️ <b>المنتج:</b> ${product.custom_name || `Hiyachat Product ${productId}`}\n🔢 <b>الكمية:</b> ${qty}\n💰 <b>السعر:</b> ${total}$\n📌 <b>الحالة:</b> جاري المعالجة`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }
    if (process.env.ADMIN_TELEGRAM_CHAT_ID) {
      await sendTelegramMessage(
        process.env.ADMIN_TELEGRAM_CHAT_ID,
        `🆕 طلب Hiyachat جديد!\n👤 الزبون: ${userRow?.username}\n🎁 المنتج: ${product.custom_name || `Hiyachat Product ${productId}`}\n📦 الكمية: ${qty}\n💰 السعر: ${total}$\n🕓 الوقت: ${new Date().toLocaleString('en-US', { hour12: false })}`,
        process.env.TELEGRAM_BOT_TOKEN
      );
    }

    // 10) تجربة موحّدة
    req.session.pendingOrderId = orderId;
    return res.redirect('/processing');

  } catch (error) {
    console.error("❌ Hiyachat Order Error:", error?.response?.data || error.message || error);
    return res.redirect(`/api-checkout/${productId}?error=server`);
  }
});



app.get('/hiyachat-section', async (req, res) => {
  const query = (sql, params) =>
    new Promise((resolve, reject) => {
      db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });

  try {
    const selectedSql = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'hiyachat'";
    const selectedProducts = await query(selectedSql);
    const selectedMap = new Map(selectedProducts.map(p => [parseInt(p.product_id), p]));

   const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');


    const apiProducts = await getCachedAPIProducts();


    const finalProducts = apiProducts
      .filter(p => selectedMap.has(p.id))
      .map(p => {
        const custom = selectedMap.get(p.id);
        return {
          id: p.id,
          name: custom.custom_name || p.name,
          image: custom.custom_image || p.image || '/images/default-product.png',
          price: custom.custom_price ? parseFloat(custom.custom_price) : parseFloat(p.price),
          variable_quantity: custom.variable_quantity === 1,
          requires_player_id: p.player_check ? 1 : 0
        };
      });

    res.render('hiyachat-section', {
      user: req.session.user,
      products: finalProducts
    });

  } catch (error) {
    console.error("❌ Error in /hiyachat-section:", error.response?.data || error.message);
    res.status(500).send("Failed to load hiyachat section.");
  }
});



app.get('/jawaker-section', async (req, res) => {
    try {
        const query = (sql, params) => new Promise((resolve, reject) => {
            db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
        });

        // 1. جلب المنتجات المفعلة لفئة pubg فقط
        const customProductsQuery = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'jawaker'";
        const customProducts = await query(customProductsQuery);

        if (customProducts.length === 0) {
            return res.render('jawaker-section', { user: req.session.user || null, products: [] });
        }

        const customProductMap = new Map(
            customProducts.map(p => [parseInt(p.product_id), p])
        );

        // 2. جلب منتجات DailyCard API
        const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');
        const apiProducts = await getCachedAPIProducts();

        // 3. دمج المنتجات
        const finalProducts = apiProducts
            .filter(apiProduct => customProductMap.has(apiProduct.id))
            .map(apiProduct => {
                const customData = customProductMap.get(apiProduct.id);
                return {
                    id: apiProduct.id,
                    name: customData.custom_name || apiProduct.name,
                    price: customData.custom_price !== null ? parseFloat(customData.custom_price) : parseFloat(apiProduct.price),
                    image: customData.custom_image || apiProduct.image || '/images/default-product.png',
                    requires_player_id: apiProduct.player_check ? 1 : 0,
                    source: 'api'
                };
            });

        res.render('jawaker-section', {
            user: req.session.user || null,
            products: finalProducts
        });

    } catch (error) {
        console.error("❌ Error loading jawaker section:", error.message);
        res.render('jawaker-section', {
            user: req.session.user || null,
            products: []
        });
    }
});
app.get('/pubg-section', async (req, res) => {
    try {
        const query = (sql, params) => new Promise((resolve, reject) => {
            db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
        });

        // 1. جلب المنتجات المفعلة لفئة pubg فقط
        const customProductsQuery = "SELECT * FROM selected_api_products WHERE active = 1 AND category = 'pubg'";
        const customProducts = await query(customProductsQuery);

        if (customProducts.length === 0) {
            return res.render('pubg-section', { user: req.session.user || null, products: [] });
        }

        const customProductMap = new Map(
            customProducts.map(p => [parseInt(p.product_id), p])
        );

        // 2. جلب منتجات DailyCard API
        const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');
        const apiProducts = await getCachedAPIProducts();

        // 3. دمج المنتجات
        const finalProducts = apiProducts
            .filter(apiProduct => customProductMap.has(apiProduct.id))
            .map(apiProduct => {
                const customData = customProductMap.get(apiProduct.id);
                return {
                    id: apiProduct.id,
                    name: customData.custom_name || apiProduct.name,
                    price: customData.custom_price !== null ? parseFloat(customData.custom_price) : parseFloat(apiProduct.price),
                    image: customData.custom_image || apiProduct.image || '/images/default-product.png',
                    requires_player_id: apiProduct.player_check ? 1 : 0,
                    source: 'api'
                };
            });

        res.render('pubg-section', {
            user: req.session.user || null,
            products: finalProducts
        });

    } catch (error) {
        console.error("❌ Error loading PUBG section:", error.message);
        res.render('pubg-section', {
            user: req.session.user || null,
            products: []
        });
    }
});



app.get(
  '/order-details/:id',
  checkAuth,
  async (req, res) => {
    const orderId = Number(req.params.id);
    const userId = Number(req.session.user?.id);

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(400).send('Invalid order request.');
    }

    try {
      const [rows] = await promisePool.query(
        `
        SELECT
          o.*,

          /* =========================
             SMM only
             ========================= */
          so.status AS smm_status,
          so.quantity AS smm_quantity,
          so.delivered_qty AS smm_delivered_qty,
          so.remains_qty AS smm_remains_qty,
          so.refund_amount AS smm_refund_amount,
          so.provider_status AS smm_provider_status,

          /* =========================
             5SIM only
             ========================= */
          fvo.id AS fivesim_local_id,
          fvo.provider_order_id AS fivesim_provider_order_id,
          fvo.phone_number AS fivesim_phone_number,
          fvo.sms_code AS fivesim_sms_code,
          fvo.sms_text AS fivesim_sms_text,
          fvo.country_code AS fivesim_country_code,
          fvo.service_code AS fivesim_service_code,
          fvo.status AS fivesim_status,
          fvo.provider_status AS fivesim_provider_status,
          fvo.expires_at AS fivesim_expires_at,
          fvo.refunded AS fivesim_refunded,
          fvo.refund_amount AS fivesim_refund_amount

        FROM orders o

        LEFT JOIN smm_orders so
          ON o.provider = 'smm'
         AND so.provider_order_id = o.provider_order_id

        LEFT JOIN fivesim_orders fvo
          ON o.provider = 'fivesim'
         AND fvo.order_id = o.id

        WHERE o.id = ?
          AND o.userId = ?

        LIMIT 1
        `,
        [orderId, userId]
      );

      if (!rows.length) {
        return res
          .status(404)
          .send('❌ Order not found or access denied.');
      }

      const row = rows[0];

      return res.render('order-details', {
        user: req.session.user,

        order: {
          id: row.id,
          userId: row.userId,
          productName: row.productName,
          price: row.price,
          purchaseDate: row.purchaseDate,
          status: row.status,

          provider: row.provider || null,
          source: row.source || null,
          fulfillment_mode: row.fulfillment_mode || null,
          stock_fallback: Number(row.stock_fallback || 0),

          /*
           * لطلبات 5SIM نخفي JSON من الواجهة.
           * البيانات الحقيقية ستظهر من fivesim_orders.
           */
          order_details:
            row.provider === 'fivesim'
              ? ''
              : row.order_details || '',

          admin_reply: row.admin_reply || '',
          provider_order_id:
            row.provider_order_id || null,

          refill_disabled:
            Number(row.refill_disabled || 0),

          // =========================
          // SMM fields
          // =========================

          smm_status:
            row.smm_status || null,

          smm_quantity:
            row.smm_quantity ?? null,

          smm_delivered_qty:
            row.smm_delivered_qty ?? null,

          smm_remains_qty:
            row.smm_remains_qty ?? null,

          smm_refund_amount:
            row.smm_refund_amount ?? null,

          smm_provider_status:
            row.smm_provider_status || null,

          // =========================
          // 5SIM fields
          // =========================

          fivesim_local_id:
            row.fivesim_local_id || null,

          fivesim_provider_order_id:
            row.fivesim_provider_order_id || null,

          fivesim_phone_number:
            row.fivesim_phone_number || null,

          fivesim_sms_code:
            row.fivesim_sms_code || null,

          fivesim_sms_text:
            row.fivesim_sms_text || null,

          fivesim_country_code:
            row.fivesim_country_code || null,

          fivesim_service_code:
            row.fivesim_service_code || null,

          fivesim_status:
            row.fivesim_status || null,

          fivesim_provider_status:
            row.fivesim_provider_status || null,

          fivesim_expires_at:
            row.fivesim_expires_at || null,

          fivesim_refunded:
            Number(row.fivesim_refunded || 0),

          fivesim_refund_amount:
            Number(row.fivesim_refund_amount || 0)
        }
      });

    } catch (error) {
      console.error(
        '❌ GET /order-details/:id error:',
        {
          orderId,
          userId,
          code: error.code,
          message: error.message || error
        }
      );

      return res.status(500).send('Server error');
    }
  }
);


app.get(
  '/order-details/:id/status.json',
  checkAuth,
  async (req, res) => {
    const orderId = Number(req.params.id);
    const userId = Number(req.session.user?.id);

    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0'
    });

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(400).json({
        ok: false,
        message: 'Bad request'
      });
    }

    try {
      const [rows] = await promisePool.query(
        `
        SELECT
          o.*,

          /* SMM only */
          so.status AS smm_status,
          so.quantity AS smm_quantity,
          so.delivered_qty AS smm_delivered_qty,
          so.remains_qty AS smm_remains_qty,
          so.refund_amount AS smm_refund_amount,
          so.provider_status AS smm_provider_status,

          /* 5SIM only */
          fvo.id AS fivesim_local_id,
          fvo.provider_order_id AS fivesim_provider_order_id,
          fvo.phone_number AS fivesim_phone_number,
          fvo.sms_code AS fivesim_sms_code,
          fvo.sms_text AS fivesim_sms_text,
          fvo.country_code AS fivesim_country_code,
          fvo.service_code AS fivesim_service_code,
          fvo.status AS fivesim_status,
          fvo.provider_status AS fivesim_provider_status,
          fvo.expires_at AS fivesim_expires_at,
          fvo.refunded AS fivesim_refunded,
          fvo.refund_amount AS fivesim_refund_amount,

          /* Latest normal delivery only */
          od.created_at AS delivery_created_at,
          od.delivery_text AS delivery_text

        FROM orders o

        LEFT JOIN smm_orders so
          ON o.provider = 'smm'
         AND so.provider_order_id = o.provider_order_id

        LEFT JOIN fivesim_orders fvo
          ON o.provider = 'fivesim'
         AND fvo.order_id = o.id

        LEFT JOIN order_deliveries od
          ON od.id = (
            SELECT od2.id
            FROM order_deliveries od2
            WHERE od2.order_id = o.id
            ORDER BY od2.created_at DESC, od2.id DESC
            LIMIT 1
          )

        WHERE o.id = ?
          AND o.userId = ?

        LIMIT 1
        `,
        [orderId, userId]
      );

      if (!rows.length) {
        return res.status(404).json({
          ok: false,
          message: 'Order not found'
        });
      }

      let row = rows[0];

      const provider = String(
        row.provider || ''
      ).trim().toLowerCase();

      // =====================================================
      // 5SIM: refresh provider data
      // =====================================================

      if (
        provider === 'fivesim' &&
        row.fivesim_provider_order_id
      ) {
        try {
          const providerOrder = await getFiveSimOrder(
            row.fivesim_provider_order_id
          );

          const providerStatus = String(
            providerOrder?.status ||
            row.fivesim_provider_status ||
            'PENDING'
          )
            .trim()
            .toUpperCase();

          const smsList = Array.isArray(providerOrder?.sms)
            ? providerOrder.sms
            : [];

          /*
           * نبحث من آخر رسالة إلى أول رسالة عن رسالة فيها
           * code أو text، بدل الاعتماد على آخر عنصر فقط.
           */
          let selectedSms = null;

          for (let i = smsList.length - 1; i >= 0; i -= 1) {
            const candidate = smsList[i] || {};

            const candidateCode = String(
              candidate.code ||
              candidate.sms_code ||
              ''
            ).trim();

            const candidateText = String(
              candidate.text ||
              candidate.sms_text ||
              candidate.message ||
              ''
            ).trim();

            if (candidateCode || candidateText) {
              selectedSms = candidate;
              break;
            }
          }

          const oldSmsCode = String(
            row.fivesim_sms_code || ''
          ).trim();

          const oldSmsText = String(
            row.fivesim_sms_text || ''
          ).trim();

          const smsCode = String(
            selectedSms?.code ||
            selectedSms?.sms_code ||
            oldSmsCode ||
            ''
          ).trim();

          const smsText = String(
            selectedSms?.text ||
            selectedSms?.sms_text ||
            selectedSms?.message ||
            oldSmsText ||
            ''
          ).trim();

          const phoneNumber = String(
            providerOrder?.phone ||
            row.fivesim_phone_number ||
            ''
          ).trim();

          const expiresAt = parseFiveSimDate(
            providerOrder?.expires ||
            providerOrder?.expires_at ||
            providerOrder?.expire ||
            row.fivesim_expires_at
          );

          const failedStatuses = new Set([
            'CANCELED',
            'CANCELLED',
            'BANNED',
            'TIMEOUT',
            'EXPIRED',
            'REFUNDED'
          ]);

          let localFiveStatus = 'pending';
          let localOrderStatus = 'In progress';

          if (smsCode || smsText) {
            localFiveStatus = 'received';
            localOrderStatus = 'Accepted';

          } else if (failedStatuses.has(providerStatus)) {
            localFiveStatus = 'failed';
            localOrderStatus = 'Rejected';

          } else {
            localFiveStatus = 'pending';
            localOrderStatus = 'In progress';
          }

          await promisePool.query(
            `
            UPDATE fivesim_orders
            SET
              phone_number = ?,
              sms_code = ?,
              sms_text = ?,
              status = ?,
              provider_status = ?,
              expires_at = ?,
              raw_response = ?,
              updated_at = NOW()
            WHERE order_id = ?
              AND user_id = ?
            `,
            [
              phoneNumber || null,
              smsCode || null,
              smsText || null,
              localFiveStatus,
              providerStatus,
              expiresAt,
              JSON.stringify(providerOrder),
              orderId,
              userId
            ]
          );

          /*
           * هذا يحدّث الحالة فقط.
           * الاسترجاع المالي يجب أن يتم داخل Job مستقل ذري.
           */
          if (
            localOrderStatus !== row.status &&
            Number(row.fivesim_refunded || 0) === 0
          ) {
            await promisePool.query(
              `
              UPDATE orders
              SET
                status = ?,
                is_new = 1
              WHERE id = ?
                AND userId = ?
                AND provider = 'fivesim'
              `,
              [
                localOrderStatus,
                orderId,
                userId
              ]
            );
          }

          row = {
            ...row,
            status: localOrderStatus,

            fivesim_phone_number:
              phoneNumber || row.fivesim_phone_number,

            fivesim_sms_code:
              smsCode || null,

            fivesim_sms_text:
              smsText || null,

            fivesim_status:
              localFiveStatus,

            fivesim_provider_status:
              providerStatus,

            fivesim_expires_at:
              expiresAt || row.fivesim_expires_at
          };

        } catch (fiveSimError) {
          console.warn('⚠️ 5SIM status refresh failed:', {
            orderId,
            providerOrderId:
              row.fivesim_provider_order_id,

            status:
              fiveSimError?.httpStatus,

            message:
              fiveSimError?.providerPayload ||
              fiveSimError?.message ||
              fiveSimError
          });

          // لا نكسر الصفحة، نرجع آخر بيانات محفوظة محليًا.
        }
      }

      // =====================================================
      // SMM block
      // =====================================================

      let smmBlock = null;

      if (
        provider === 'smm' &&
        row.smm_status
      ) {
        const orderedQty = Math.max(
          0,
          Number(row.smm_quantity || 0)
        );

        const hasDelivered =
          row.smm_delivered_qty !== null &&
          row.smm_delivered_qty !== undefined;

        let deliveredQty;
        let remainsQty;

        if (hasDelivered) {
          deliveredQty = Math.max(
            0,
            Number(row.smm_delivered_qty || 0)
          );

          remainsQty = Math.max(
            0,
            Number(row.smm_remains_qty ?? (
              orderedQty - deliveredQty
            ))
          );
        } else {
          remainsQty = Math.max(
            0,
            Number(row.smm_remains_qty || 0)
          );

          deliveredQty = Math.max(
            0,
            orderedQty - remainsQty
          );
        }

        deliveredQty = Math.min(
          deliveredQty,
          orderedQty
        );

        smmBlock = {
          ordered: orderedQty,
          delivered: deliveredQty,
          remains: remainsQty,

          provider_status:
            row.smm_provider_status ||
            row.smm_status ||
            ''
        };
      }

      // =====================================================
      // 5SIM response block
      // =====================================================

      let fiveSimBlock = null;

      if (provider === 'fivesim') {
        fiveSimBlock = {
          phone_number:
            row.fivesim_phone_number || null,

          sms_code:
            row.fivesim_sms_code || null,

          sms_text:
            row.fivesim_sms_text || null,

          country_code:
            row.fivesim_country_code || null,

          service_code:
            row.fivesim_service_code || null,

          status:
            row.fivesim_status || 'pending',

          provider_status:
            row.fivesim_provider_status || null,

          expires_at:
            row.fivesim_expires_at || null,

          refunded:
            Number(row.fivesim_refunded || 0) === 1,

          refund_amount:
            Number(row.fivesim_refund_amount || 0)
        };
      }

      // =====================================================
      // Normal SQL/stock delivery only
      // =====================================================

      const isNormalDeliveryOrder =
        provider !== 'smm' &&
        provider !== 'fivesim';

      const deliveryText = String(
        row.delivery_text || ''
      ).trim();

      const hasDelivery =
        isNormalDeliveryOrder &&
        Boolean(deliveryText);

      let deliveryPreview = '';

      if (hasDelivery) {
        deliveryPreview =
          deliveryText.length <= 10
            ? 'Delivered'
            : `${deliveryText.slice(0, 3)}***${deliveryText.slice(-3)}`;
      }

      let pendingManual = false;

      if (isNormalDeliveryOrder) {
        pendingManual =
          String(
            row.fulfillment_mode || ''
          ).toLowerCase() === 'stock' &&
          Number(
            row.stock_fallback || 0
          ) === 1;
      }

      const rawAdminReply = String(
        row.admin_reply || ''
      );

      const adminReplyForClient =
        hasDelivery
          ? ''
          : rawAdminReply;

      const displayReply =
        hasDelivery
          ? deliveryPreview || 'Delivered'
          : rawAdminReply.trim()
            ? rawAdminReply
            : '';

      const isShahid =
        provider !== 'fivesim' &&
        String(row.order_details || '')
          .includes('Shahid API');

      const isPendingShahid =
        isShahid &&
        String(row.status || '') === 'Waiting' &&
        rawAdminReply
          .toLowerCase()
          .includes('pending');

      return res.json({
        ok: true,

        provider,

        status:
          row.status || 'Waiting',

        status_normalized:
          String(
            row.status || 'Waiting'
          ).toLowerCase(),

        admin_reply:
          adminReplyForClient,

        display_reply:
          displayReply,

        smm:
          smmBlock,

        fivesim:
          fiveSimBlock,

        is_shahid:
          isShahid,

        is_pending_shahid:
          isPendingShahid,

        delivery_preview:
          deliveryPreview,

        delivery: {
          has_delivery:
            hasDelivery,

          preview:
            deliveryPreview,

          pending_manual:
            pendingManual,

          delivery_created_at:
            row.delivery_created_at || null
        }
      });

    } catch (error) {
      console.error(
        '❌ GET /order-details/:id/status.json:',
        {
          orderId,
          userId,
          code:
            error.code,
          message:
            error.message || error
        }
      );

      return res.status(500).json({
        ok: false,
        message: 'Server error'
      });
    }
  }
);



// =====================================================
// Order Delivery JSON
// خاص فقط بالطلبات العادية / DailyCard / SQL delivery
// لا يستخدم مع SMM أو 5SIM
// =====================================================

app.get(
  '/order-details/:id/delivery.json',
  checkAuth,
  async (req, res) => {
    const orderId = Number(req.params.id);
    const userId = Number(req.session.user?.id);

    // منع تخزين الرد بالمتصفح
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0'
    });

    if (
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(401).json({
        ok: false,
        message: 'Unauthorized'
      });
    }

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0
    ) {
      return res.status(400).json({
        ok: false,
        message: 'Invalid order ID'
      });
    }

    try {
      // ==========================================
      // 1) قراءة الطلب والتأكد من ملكيته
      // ==========================================

      const [[order]] = await promisePool.query(
        `
        SELECT
          id,
          userId,
          provider,
          status,
          fulfillment_mode,
          stock_fallback
        FROM orders
        WHERE id = ?
          AND userId = ?
        LIMIT 1
        `,
        [
          orderId,
          userId
        ]
      );

      if (!order) {
        return res.status(404).json({
          ok: false,
          message: 'Order not found'
        });
      }

      const provider = String(
        order.provider || ''
      )
        .trim()
        .toLowerCase();

      // ==========================================
      // 2) منع خلط الأنظمة
      // ==========================================

      if (provider === 'fivesim') {
        return res.status(400).json({
          ok: false,
          message:
            'Virtual number details are available through the 5SIM order status endpoint.'
        });
      }

      if (provider === 'smm') {
        return res.status(400).json({
          ok: false,
          message:
            'Social media orders do not use the delivery endpoint.'
        });
      }

      // ==========================================
      // 3) قراءة أحدث Delivery فقط
      // ==========================================

      const [[delivery]] = await promisePool.query(
        `
        SELECT
          id,
          delivery_text,
          created_at
        FROM order_deliveries
        WHERE order_id = ?
        ORDER BY
          created_at DESC,
          id DESC
        LIMIT 1
        `,
        [orderId]
      );

      const deliveryText = String(
        delivery?.delivery_text || ''
      ).trim();

      if (!deliveryText) {
        const isPendingManual =
          String(
            order.fulfillment_mode || ''
          ).toLowerCase() === 'stock' &&
          Number(
            order.stock_fallback || 0
          ) === 1;

        return res.status(404).json({
          ok: false,
          message: isPendingManual
            ? 'This order is pending manual delivery.'
            : 'No delivery is available yet.',
          pending_manual: isPendingManual,
          status: order.status || 'Waiting'
        });
      }

      // ==========================================
      // 4) الرد النهائي
      // ==========================================

      return res.json({
        ok: true,

        order_id: order.id,
        provider: provider || null,
        status: order.status || null,

        delivery: deliveryText,
        delivered_at:
          delivery.created_at || null
      });

    } catch (error) {
      console.error(
        '❌ GET /order-details/:id/delivery.json:',
        {
          orderId,
          userId,
          code: error.code,
          message: error.message || error
        }
      );

      return res.status(500).json({
        ok: false,
        message: 'Server error'
      });
    }
  }
);




app.get('/order-status/:orderId', (req, res) => {
  const orderId = req.params.orderId;
  res.redirect(`/order-details/${orderId}`);
});

app.get('/db-test', (req, res) => {
  const sql = "SELECT 1";
  db.query(sql, (err, result) => {
    if (err) return res.send("❌ DB FAILED: " + err.message);
    res.send("✅ DB OK!");
  });
});



app.post('/admin/api-products/reset', checkAdmin, async (req, res) => {
  try {
    const id = Number(req.body.productId);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid productId' });
    }

    // عدّل الأعمدة حسب جدولك الفعلي (احذف اللي مش موجود عندك)
    await q(`
      UPDATE selected_api_products
      SET active = 0,
          custom_price = NULL,
          custom_image = NULL,
          custom_name = NULL,
          category = NULL
      WHERE product_id = ?
    `, [id]);

    return res.json({ success: true, message: `Local settings reset for product ${id}` });
  } catch (e) {
    console.error('❌ reset api product error:', e);
    return res.status(500).json({ success: false, message: e.message || 'Reset failed' });
  }
});



// =================== API CATEGORIES (Admin) ===================
function slugify(str = '') {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/[^\u0600-\u06FF\w\s-]/g, '') // يسمح بالعربي والأحرف/الأرقام والفراغ والـ -
    .replace(/\s+/g, '-')                   // فراغات -> -
    .replace(/-+/g, '-');                   // دمج - المتتالية
}

// لائحة الفئات
app.get('/admin/api-categories', checkAdmin, async (req, res) => {
  try {
    const rows = await q(`
      SELECT c.*, COUNT(sap.product_id) AS products_count
      FROM api_categories c
      LEFT JOIN selected_api_products sap ON sap.category = c.slug
      GROUP BY c.id
      ORDER BY c.sort_order ASC, c.label ASC
    `);
    res.render('admin-api-categories', { user: req.session.user || null, categories: rows, flash: req.session.flash || null });
    req.session.flash = null;
  } catch (e) {
    console.error('List api_categories error:', e);
    res.status(500).send('Failed to load categories');
  }
});

// فورم إضافة
app.get('/admin/api-categories/new', checkAdmin, (req, res) => {
  res.render('admin-api-category-form', {
    user: req.session.user || null,
    mode: 'create',
     cat: { label: '', slug: '', image: '', sort_order: 0, active: 1, section: 'games' }
  });
});

// حفظ الإضافة
app.post('/admin/api-categories/new', checkAdmin, async (req, res) => {
  try {
    const { label, slug, image, sort_order, active, section } = req.body;
    const s = slug ? slugify(slug) : slugify(label);
     const allowed = ['apps', 'games'];
     const sec = allowed.includes(String(section)) ? section : 'games';
    if (!label || !s) {
      req.session.flash = { type: 'danger', msg: 'Label/Slug مطلوبين.' };
      return res.redirect('/admin/api-categories/new');
    }
     await q(
     `INSERT INTO api_categories (label, slug, section, image, sort_order, active)
      VALUES (?, ?, ?, ?, ?, ?)`,
     [label, s, sec, image || null, parseInt(sort_order || 0), active ? 1 : 0]
   );
    req.session.flash = { type: 'success', msg: 'تم إنشاء الفئة بنجاح.' };
    res.redirect('/admin/api-categories');
  } catch (e) {
    console.error('Create api_category error:', e);
    req.session.flash = { type: 'danger', msg: e.code === 'ER_DUP_ENTRY' ? 'Slug مستخدم من قبل.' : 'فشل إنشاء الفئة.' };
    res.redirect('/admin/api-categories/new');
  }
});

// فورم تعديل
app.get('/admin/api-categories/:id/edit', checkAdmin, async (req, res) => {
  try {
    const [cat] = await q(`SELECT * FROM api_categories WHERE id = ?`, [req.params.id]);
    if (!cat) return res.status(404).send('Category not found');
    res.render('admin-api-category-form', {
      user: req.session.user || null,
      mode: 'edit',
      cat
    });
  } catch (e) {
    console.error('Edit form api_category error:', e);
    res.status(500).send('Failed to load form');
  }
});

// حفظ التعديل
app.post('/admin/api-categories/:id/edit', checkAdmin, async (req, res) => {
  try {
    const { label, slug, image, sort_order, active, section } = req.body;
    const s = slug ? slugify(slug) : slugify(label);
    const allowed = ['apps', 'games'];
    const sec = allowed.includes(String(section)) ? section : 'games';
    await q(
      `UPDATE api_categories
       SET label = ?, slug = ?, section = ?, image = ?, sort_order = ?, active = ?
       WHERE id = ?`,
      [label, s, sec, image || null, parseInt(sort_order || 0), active ? 1 : 0, req.params.id]
    );
    req.session.flash = { type: 'success', msg: 'تم تحديث الفئة.' };
    res.redirect('/admin/api-categories');
  } catch (e) {
    console.error('Update api_category error:', e);
    req.session.flash = { type: 'danger', msg: e.code === 'ER_DUP_ENTRY' ? 'Slug مستخدم من قبل.' : 'فشل التحديث.' };
    res.redirect(`/admin/api-categories/${req.params.id}/edit`);
  }
});

// تفعيل/تعطيل سريع
app.post('/admin/api-categories/:id/toggle', checkAdmin, async (req, res) => {
  try {
    await q(`UPDATE api_categories SET active = IF(active=1,0,1) WHERE id = ?`, [req.params.id]);
    res.redirect('/admin/api-categories');
  } catch (e) {
    console.error('Toggle api_category error:', e);
    res.status(500).send('Toggle failed');
  }
});

// حذف (يمنع الحذف إذا عليها منتجات)
app.post('/admin/api-categories/:id/delete', checkAdmin, async (req, res) => {
  try {
    const [cat] = await q(`SELECT * FROM api_categories WHERE id = ?`, [req.params.id]);
    if (!cat) {
      req.session.flash = { type: 'warning', msg: 'الفئة غير موجودة.' };
      return res.redirect('/admin/api-categories');
    }
    const [{ cnt }] = await q(`SELECT COUNT(*) AS cnt FROM selected_api_products WHERE category = ?`, [cat.slug]);
    if (cnt > 0) {
      req.session.flash = { type: 'warning', msg: 'لا يمكن الحذف لأن هناك منتجات مرتبطة. عطّلها بدلًا من ذلك.' };
      return res.redirect('/admin/api-categories');
    }
    await q(`DELETE FROM api_categories WHERE id = ?`, [req.params.id]);
    req.session.flash = { type: 'success', msg: 'تم الحذف.' };
    res.redirect('/admin/api-categories');
  } catch (e) {
    console.error('Delete api_category error:', e);
    req.session.flash = { type: 'danger', msg: 'فشل الحذف.' };
    res.redirect('/admin/api-categories');
  }
});


// صفحة قائمة منتجات كاتيجوري واحدة (ديناميكي)
app.get('/apps/:slug', async (req, res) => {
  const { slug } = req.params;
  const q = (sql, p = []) => new Promise((ok, no) => db.query(sql, p, (e, r) => e ? no(e) : ok(r)));

  const asBool = (v) => Number(v) === 1;
  const asNum  = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  try {
    const [category] = await q(
      `SELECT id, label, slug, image AS image_url
       FROM api_categories
       WHERE slug = ? AND active = 1 AND section = 'apps'
       LIMIT 1`,
      [slug]
    );
    if (!category) return res.status(404).send('Category not found');

    // ✅ خفّف الأعمدة + تأكد من القيم
    const selected = await q(
      `SELECT
         product_id, custom_price, custom_image, custom_name, category, active,
         is_out_of_stock, variable_quantity, unit_label, player_check
       FROM selected_api_products
       WHERE active = 1 AND category = ?`,
      [slug]
    );

    const map = new Map(selected.map(p => [Number(p.product_id), p]));

    const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');
    const apiProducts = await getCachedAPIProducts();

    const products = apiProducts
      .filter(p => map.has(Number(p.id)))
      .map(p => {
        const c = map.get(Number(p.id));

        const isQty = asBool(c.variable_quantity);

        // ✅ price: fixed -> custom_price (حتى لو 0) وإلا API price
        const price = isQty ? null : asNum((c.custom_price ?? p.price), 0);

        // ✅ flags normalized
        const outOfStock = asBool(c.is_out_of_stock);

        // ✅ DEBUG (احذفها بعد ما تتأكد)
        console.log('DEBUG OOS', { id: p.id, db: c.is_out_of_stock, outOfStock });

        return {
          id: Number(p.id),
          name: c.custom_name ?? p.name,
          image: c.custom_image ?? p.image ?? '/images/default-product.png',
          price,
          variable_quantity: isQty,
          unit_label: c.unit_label ?? 'units',
          requires_player_id: asBool(c.player_check ?? p.player_check) ? 1 : 0,
          is_out_of_stock: outOfStock
        };
      });

    res.render('api-category-list', {
      user: req.session.user || null,
      category: { ...category, image_url: category.image_url || '/images/default-category.png' },
      products
    });

  } catch (err) {
    console.error('Load /apps/:slug error:', err);
    res.status(500).send('Failed to load category products');
  }
});


// Flush API cache
app.get('/admin/dev/flush-api-cache', checkAdmin, async (req, res) => {
  try {
    // لو عندك كاش داخلي بالذاكرة
    if (global.__apiProductsCache) global.__apiProductsCache = null;

    // ولو بتستخدم ملف/خانة كاش… امسحه هنا لو موجود
    res.send({ ok: true, flushed: true });
  } catch (e) {
    res.status(500).send({ ok: false, error: e.message });
  }
});

app.get('/admin/dev/list-quantity', checkAdmin, async (req, res) => {
  try {
    // احصل على نسخة "طازة" من دون كاش
    const products = await getCachedAPIProducts(/* fresh = */ true);
    const list = (products || [])
      .filter(p => (p.product_type === 'quantity'))
      .map(p => ({
        id: p.id,
        name: p.name,
        price: p.price,
        category_id: p.parent_id || null,
        player_check: !!p.player_check
      }));
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/admin/dev/find-product/:id', checkAdmin, async (req, res) => {
  try {
    const { getCachedAPIProducts } = require('./utils/getCachedAPIProducts');
    const list = await getCachedAPIProducts();
    const id = Number(req.params.id);
    const product = list.find(p => p.id === id);
    res.json({ found: !!product, product: product || null });
  } catch (e) {
    res.status(500).json({ found: false, error: e.message });
  }
});





app.get('/admin/dev/sync-now', checkAdmin, async (req, res) => {
  if (isMaintenance()) {
    return res.status(503).send('⛔ Maintenance window — try after it ends.');
  }
  try {
    await syncJob();
    res.send('✅ Sync done');
  } catch (e) {
    res.status(500).send('❌ Sync error: ' + e.message);
  }
});

startFiveSimOrderJob({
  promisePool,
  sendTelegramMessage,
  getFiveSimOrder,
  cancelFiveSimOrder
});

const bot = require('./telegram/bot');


// =============================================
//                  START SERVER
// =============================================

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server running on port ${PORT}`);

  // ---- DB health gate ----
  const dbHealthy = async () => {
    try {
      await promisePool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  };

  // =========================================================
  // syncSMM safe runner (no crash, no overlap, + backoff)
  // =========================================================
  let syncSmmRunning = false;
  let smmBackoffMs = 0;

  const runSyncSMM = async () => {
    if (syncSmmRunning) return;

    if (smmBackoffMs > 0) {
      console.log(`⏳ syncSMM backoff ${Math.round(smmBackoffMs / 1000)}s`);
      return;
    }

    if (typeof isMaintenance === 'function' && isMaintenance()) return;

    if (!(await dbHealthy())) {
      console.log('⏭️ syncSMM skipped: DB not ready');
      smmBackoffMs = 30_000;
      setTimeout(() => { smmBackoffMs = 0; }, smmBackoffMs);
      return;
    }

    syncSmmRunning = true;
    try {
      await syncSMM();
      smmBackoffMs = 0;
    } catch (e) {
      console.error('❌ syncSMM run error:', e?.message || e);
      smmBackoffMs = smmBackoffMs ? Math.min(smmBackoffMs * 2, 10 * 60 * 1000) : 30_000;
      setTimeout(() => { smmBackoffMs = 0; }, smmBackoffMs);
    } finally {
      syncSmmRunning = false;
    }
  };

  // =========================================================
  // syncProviderOrders safe runner (syncJob) + backoff
  // =========================================================
  let providerRunning = false;
  let providerBackoffMs = 0;

  const runSyncProvider = async () => {
    if (providerRunning) return;

    if (providerBackoffMs > 0) {
      console.log(`⏳ syncProviderOrders backoff ${Math.round(providerBackoffMs / 1000)}s`);
      return;
    }

    if (typeof isMaintenance === 'function' && isMaintenance()) return;

    if (!(await dbHealthy())) {
      console.log('⏭️ syncProviderOrders skipped: DB not ready');
      providerBackoffMs = 30_000;
      setTimeout(() => { providerBackoffMs = 0; }, providerBackoffMs);
      return;
    }

    providerRunning = true;
    try {
      await syncJob(); // ✅ نفس الدالة اللي عندك
      providerBackoffMs = 0;
    } catch (e) {
      console.error('❌ syncProviderOrders error:', e?.message || e);
      providerBackoffMs = providerBackoffMs ? Math.min(providerBackoffMs * 2, 10 * 60 * 1000) : 30_000;
      setTimeout(() => { providerBackoffMs = 0; }, providerBackoffMs);
    } finally {
      providerRunning = false;
    }
  };

  // ✅ تشغيل أولي
  runSyncSMM();
  runSyncProvider();

  // ✅ خفّف الضغط: كل 3 دقائق (بدل 50 ثانية)
  setInterval(runSyncSMM, 3 * 60 * 1000);
  setInterval(runSyncProvider, 3 * 60 * 1000);

 

  // =========================
  // ✅ Telegram Webhook setup (DISABLED on Railway)
  // =========================
  const publicUrl = process.env.PUBLIC_URL;
  if (!publicUrl) {
    console.log("⚠️ PUBLIC_URL missing -> Telegram webhook setup skipped");
  } else {
    const webhookUrl = `${publicUrl}/telegram/webhook`;
    console.log("ℹ️ Webhook URL should be:", webhookUrl);
    console.log("ℹ️ Webhook setup skipped on Railway due to Telegram outbound timeouts.");
  }
});
