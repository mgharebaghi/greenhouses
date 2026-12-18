# راه‌اندازی تگ‌های RFID

نسخه آزمایشی مستقل از سفارش‌ها. فرم در /dashboard/rfid است. مسیر فعال اسکن EPC Gen2 است.
ISO 18000-6B برای ثبت دستی است. کد به صورت هگز با تعداد رقم زوج، بدون حذف صفرهای ابتدا، نگهداری می‌شود.
سایت DateAdded را تعیین می‌کند. LastScannedAt فقط از رسید معتبر خواندن گرفته می‌شود.

## پیش از استقرار

در پوشه سایت و با اتصال مجاز، نام دیتابیس را بررسی کنید. برای تست از نسخه آزمایشی به‌روز استفاده کنید.
دستور اول introspection فقط‌خواندنی و بدون بازنویسی فایل پروژه است. اختلافات را قبل از اعمال مرور کنید.

```powershell
node node_modules/prisma/build/index.js db pull --print
node node_modules/prisma/build/index.js db pull
git diff -- prisma/schema.prisma
node node_modules/prisma/build/index.js validate
node node_modules/prisma/build/index.js generate
```

اگر جدول یا نام، نوع، طول و nullability ستون‌ها با مدل مورد استفاده در features/rfid/server/registry.ts تفاوت داشت، پیش از استقرار نگاشت و تست‌ها را تطبیق دهید.
پس از تأیید تغییرات واقعی، هش قرارداد را مطابق tests/architecture.test.ts بازبینی کنید.
این مرحله هیچ db push یا migrate نیاز ندارد. برای جستجوی سریع و جلوگیری از تکرار در همه مسیرهای نوشتن،
پس از بررسی کدهای تکراری و تأیید DBA یک ایندکس یکتای فیلترشده روی RFIDTagCode برای مقادیر غیر NULL توصیه می‌شود. این ایندکس اجرا نشده است.
مسیر فعلی با تراکنش Serializable و رسیدگی به خطای یکتایی کار می‌کند.

## تنظیم سرور

یک کلید تصادفی ۳۲ بایتی برای امضا و یک توکن مستقل برای هر ایستگاه تولید و در مخزن اسرار محیط استقرار ذخیره کنید.
برای هر مقدار جداگانه از node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" در ترمینال خصوصی استفاده کنید.
هیچ‌کدام NEXT_PUBLIC نیستند. نمونه پایین مقادیر قابل جایگزینی است.
عدد 42 شناسه داخلی کاربر سایت است. انتخاب ایستگاه بر اساس این فهرست است و در صورت چند گزینه اپراتور انتخاب می‌کند.

```text
Next.js
RFID_SIGNING_KEY=<shared-signing-secret>
RFID_ACCESS={"42":["ST-001"]}

Gateway
RFID_SIGNING_KEY=<shared-signing-secret>
RFID_ORIGIN=https://test.mygreenhouses.ir
RFID_DEVICES={"ST-001":"<distinct-device-token>"}
```

Gateway با node gateway/server.cjs از ریشه پروژه اجرا می‌شود. برای Docker از docker build -f gateway/Dockerfile -t greenhouse-rfid-gateway . استفاده کنید.
فقط یک replica و شبکه داخلی خصوصی، بدون انتشار پورت 8787 به اینترنت. نام سرویس نمونه rfid-gateway است.
در reverse proxy دامنه سایت با TLS معتبر این مسیر را قبل از مسیر عمومی قرار دهید.
در لبه نرخ اتصال و تعداد اتصال همزمان را محدود کنید و محتوای پیام را لاگ نکنید.

```nginx
location = /ws/rfid {
    proxy_pass http://rfid-gateway:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 60s;
}
```

Gateway از ws همراه نسخه قفل‌شده Next استفاده می‌کند. پس از ارتقای Next تست Gateway را اجرا کنید.
مرورگر بلیت یک‌بارمصرف ۳۰ثانیه‌ای می‌گیرد. اعتبار اتصال مرورگر ۵ دقیقه است و دوباره احراز می‌شود.
مهلت ایمنی سرویس بدون تمدید ۲۰ ثانیه است. درگاه هر ۵ ثانیه تا پایان نشست و تا زمانی که مرورگر پاسخ می‌دهد، اسکن را تمدید می‌کند. اعتبار رسید ۱۵ دقیقه و ارتباط به ازای هر ایستگاه انحصاری است.
توکن ایستگاه فقط در سرویس و Gateway نگهداری شود. با تغییر دسترسی‌ها اتصال‌های موجود را نیز خاتمه دهید.

## تست

```powershell
node --test gateway/test.cjs
npm run check
npm run test:architecture
```

پس از نصب مطابق README پروژه سرویس، در اطلاعات پایه، تگ‌های RFID، افزودن را باز کنید.
هنگام قطع دستگاه باید سرویس آنلاین و دستگاه قطع باشد. اتصال را برقرار کنید و مشخصات Firmware را ببینید.
یک تگ را نزدیک کنید، خواندن را بزنید و توقف خودکار را ببینید. با تگ دوم خواندن مجدد را آزمایش کنید.
لغو باید بدون ذخیره باشد. سپس یک تگ را ثبت و همان کد را دوباره امتحان کنید. با دو مرورگر کنترل انحصاری را بررسی کنید.
در پایان قطع اینترنت، بستن فرم، اتصال دوباره، تغییر COM و شروع خودکار پس از راه‌اندازی مجدد ویندوز را آزمایش کنید.
