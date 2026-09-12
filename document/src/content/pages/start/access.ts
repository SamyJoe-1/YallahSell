import type { DocPage } from "../../types";

const W = 2160;
const H = 1350;

const page: DocPage = {
  slug: "start/access",
  title: { en: "Getting in", ar: "الدخول" },
  summary: {
    en: "Sign in, sign up, or reset a password — three short screens.",
    ar: "تسجيل الدخول، إنشاء حساب، أو إعادة تعيين كلمة المرور — ثلاث شاشات قصيرة.",
  },
  source: [
    "frontend/src/app/(auth)/**",
    "frontend/src/components/auth/**",
  ],
  blocks: [
    { kind: "h", level: 2, id: "login", text: { en: "Signing in", ar: "تسجيل الدخول" } },
    {
      kind: "split",
      shot: {
        src: "start/login.png",
        width: W,
        height: H,
        alt: {
          en: "The sign-in screen, with email or phone, password, a remember-me checkbox and a Google sign-in button.",
          ar: "شاشة تسجيل الدخول، مع البريد أو الهاتف وكلمة المرور وخانة تذكرني وزر تسجيل الدخول عبر جوجل.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Email or phone, plus your password. ==Google sign-in== works too, once, then remembers you. If the account has 2FA on, a 6-digit code screen follows.",
            ar: "البريد أو الهاتف، وكلمة المرور. ==تسجيل الدخول عبر جوجل== يعمل أيضًا، مرة واحدة ثم يتذكرك. إذا كانت المصادقة الثنائية مفعّلة، تظهر شاشة رمز من ٦ أرقام بعدها.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "register", text: { en: "Creating an account", ar: "إنشاء حساب" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "start/register.png",
        width: W,
        height: H,
        alt: {
          en: "The registration screen, first step of the sign-up wizard: name, email, password and phone.",
          ar: "شاشة التسجيل، الخطوة الأولى من معالج إنشاء الحساب: الاسم والبريد وكلمة المرور والهاتف.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Up to four steps: your name/email/password/phone, then optional business info, then an optional ID upload, then a code sent to your email. ==Only step one is required== — the rest can be filled in later.",
            ar: "حتى أربع خطوات: اسمك وبريدك وكلمة مرورك وهاتفك، ثم معلومات عمل اختيارية، ثم رفع هوية اختياري، ثم رمز يُرسل لبريدك. ==الخطوة الأولى فقط مطلوبة== — والباقي يمكن إكماله لاحقًا.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "reset", text: { en: "Forgotten password", ar: "نسيت كلمة المرور" } },
    {
      kind: "split",
      shot: {
        src: "start/forgot-password.png",
        width: W,
        height: H,
        alt: {
          en: "The forgotten-password screen asking for an email address.",
          ar: "شاشة نسيت كلمة المرور تطلب البريد الإلكتروني.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Enter your email, enter the code it sends, set a new password. Three screens, no dead ends.",
            ar: "أدخل بريدك، أدخل الرمز الذي يصلك، عيّن كلمة مرور جديدة. ثلاث شاشات، بلا طريق مسدود.",
          },
        },
      ],
    },
  ],
};

export default page;
