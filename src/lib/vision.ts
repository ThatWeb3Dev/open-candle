// Copy for the Vision page. Languages without an entry fall back to English.
export type Vision = {
  eyebrow: string;
  title: string;
  intro: string;
  sections: { k: string; h: string; p: string }[];
  principlesTitle: string;
  principles: { h: string; p: string }[];
  closing: string;
};

const en: Vision = {
  eyebrow: "Our vision",
  title: "Crypto for everyone, starting at the grassroots.",
  intro:
    "Millions of people have never set up an email account or received an OTP. Most crypto apps lose them at the first screen. We want to reach them first.",
  sections: [
    {
      k: "01",
      h: "The hurdle comes before the trade",
      p: "Most crypto apps start with email, phone verification, OTPs and long forms. For someone who has never used an email account, the journey ends there. The people who get through often meet a second wall: the fear of losing real money on their very first tap.",
    },
    {
      k: "02",
      h: "Zero hurdles",
      p: "On Open Candle you choose a username and a password. Nothing else. No email, no OTP, no documents. You get $1,000 in demo money and you can trade real Solana assets at live prices, in the language you speak at home.",
    },
    {
      k: "03",
      h: "The freedom to fail",
      p: "Here a mistake costs nothing. Buy too high, sell too early, get liquidated on a 20× long. See exactly why it happened, reset your wallet and try again. You learn how markets move, and how you react when they move against you, before any of your own money is involved.",
    },
    {
      k: "04",
      h: "Real money only when you are ready",
      p: "Real trading on Solana will come, for the people who want it. We don't push anyone there. Moving to real investment should be a choice you make because you understand what you are doing.",
    },
  ],
  principlesTitle: "What we hold ourselves to",
  principles: [
    { h: "Zero hurdles", p: "If a step stops a first-time user, we remove it." },
    { h: "Your language", p: "14 languages today, more as we grow." },
    { h: "Freedom to fail", p: "Practice money, unlimited restarts, no judgement." },
    { h: "Honest numbers", p: "Every fee, every liquidation price, shown before you click." },
    { h: "Grassroots first", p: "Built for the next billion users, not the first million." },
  ],
  closing: "Crypto should be something everyone can understand.",
};

const hi: Vision = {
  eyebrow: "हमारा विज़न",
  title: "क्रिप्टो सबके लिए, ज़मीनी स्तर से शुरू।",
  intro:
    "करोड़ों लोगों ने कभी ईमेल अकाउंट नहीं बनाया, कभी OTP नहीं पाया। ज़्यादातर क्रिप्टो ऐप उन्हें पहली ही स्क्रीन पर खो देते हैं। हम सबसे पहले उन्हीं तक पहुँचना चाहते हैं।",
  sections: [
    {
      k: "01",
      h: "रुकावट ट्रेड से पहले ही आ जाती है",
      p: "ज़्यादातर क्रिप्टो ऐप ईमेल, फ़ोन वेरिफ़िकेशन, OTP और लंबे फ़ॉर्म से शुरू होते हैं। जिसने कभी ईमेल इस्तेमाल नहीं किया, उसका सफ़र वहीं खत्म हो जाता है। जो आगे निकल जाते हैं, उनके सामने दूसरी दीवार होती है: पहले ही टैप पर असली पैसा खोने का डर।",
    },
    {
      k: "02",
      h: "ज़ीरो रुकावट",
      p: "Open Candle पर आप बस एक यूज़रनेम और पासवर्ड चुनते हैं। और कुछ नहीं। न ईमेल, न OTP, न कोई डॉक्यूमेंट। आपको $1,000 डेमो पैसे मिलते हैं और आप लाइव कीमतों पर असली Solana एसेट्स ट्रेड कर सकते हैं, उस भाषा में जो आप घर पर बोलते हैं।",
    },
    {
      k: "03",
      h: "गलती करने की आज़ादी",
      p: "यहाँ गलती की कोई कीमत नहीं। महंगा खरीदें, जल्दी बेच दें, 20× लॉन्ग पर लिक्विडेट हो जाएं। साफ़ देखें कि ऐसा क्यों हुआ, वॉलेट रीसेट करें और फिर से कोशिश करें। अपना पैसा लगाने से पहले ही आप सीख जाते हैं कि मार्केट कैसे चलता है, और जब वो आपके खिलाफ़ जाता है तो आप कैसे रिएक्ट करते हैं।",
    },
    {
      k: "04",
      h: "असली पैसा तभी, जब आप तैयार हों",
      p: "Solana पर रियल ट्रेडिंग आएगी, उनके लिए जो इसे चाहते हैं। हम किसी को वहाँ धकेलते नहीं। असली निवेश का फ़ैसला तब होना चाहिए जब आप समझते हों कि आप क्या कर रहे हैं।",
    },
  ],
  principlesTitle: "हमारे उसूल",
  principles: [
    { h: "ज़ीरो रुकावट", p: "जो कदम नए यूज़र को रोकता है, हम उसे हटा देते हैं।" },
    { h: "आपकी भाषा", p: "आज 14 भाषाएं, आगे और भी।" },
    { h: "गलती करने की आज़ादी", p: "प्रैक्टिस मनी, अनगिनत रीस्टार्ट, कोई जजमेंट नहीं।" },
    { h: "ईमानदार आंकड़े", p: "हर फीस, हर लिक्विडेशन कीमत, क्लिक से पहले दिखाई जाती है।" },
    { h: "ज़मीनी स्तर पहले", p: "अगले अरब यूज़र्स के लिए बना, पहले दस लाख के लिए नहीं।" },
  ],
  closing: "क्रिप्टो ऐसा होना चाहिए जिसे हर कोई समझ सके।",
};

export const VISION: Record<string, Vision> = { en, hi };
