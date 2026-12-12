import type { Chapter } from "./chapters";

/**
 * "Raat ki Dilli: Aakhri Show". Four night chapters in Delhi's quiet old malls. Pure game
 * fiction: the real malls are only mostly empty, never reported haunted. The eerie is just the
 * atmosphere of dark corridors, rows of shutters and an empty amphitheatre, told with
 * affection for the malls we grew up in.
 */
export const SHOW_CHAPTERS: readonly Chapter[] = [
  {
    id: "escalator",
    place: "Star City Mall, Mayur Vihar",
    title: "Khud Chalti Seedhi",
    story:
      "Raat ke baarah baje, mall ke gaaliyare mein sirf emergency batti jal rahi hai. Door se ek escalator khud-ba-khud chal padta hai, ghar-ghar ki awaaz ke saath. Upar ki manzil par halki roshni hai, jaise koi bula raha ho. Bachpan mein is par chadhne ka maza yaad hai? Aaj bas sochna.",
    choices: [
      { id: "ride", text: "Chalti escalator par chadh jaana" },
      { id: "stairs", text: "Seedhiyan lo, chalti escalator ko haath bhi mat lagao" },
      { id: "wait", text: "Escalator ke neeche khade ho ke intezaar karna" },
    ],
    correct: "stairs",
    passed: "Seedhiyan khatam. Neeche escalator ruk gayi, jaise kisi ne shukriya kaha ho.",
  },
  {
    id: "shutters",
    place: "North Pacific Mall, Pitampura",
    title: "Shutter ki Knock",
    story:
      "Dukaanon ki lambi qatar, har shutter neeche, har taale par dhool. Achanak ek shutter ke andar se teen dhimi knock aati hain. Tak, tak, tak. Corridor mein tumhare alawa koi nahi. Lagta hai andar koi dukaan khulne ka intezaar kar raha hai.",
    choices: [
      { id: "lift", text: "Shutter thoda upar uthake andar jhaankna" },
      { id: "knock", text: "Do baar wapas knock karke aage badh jaana" },
      { id: "run", text: "Daud ke corridor se bhaag jaana" },
    ],
    correct: "knock",
    passed: "Peeche se ek halki si 'shukriya' ki awaaz. Shutter ab bhi band hai, par corridor kuch garam lagta hai.",
  },
  {
    id: "mannequin",
    place: "JMD Kohinoor Mall, Greater Kailash",
    title: "Palatte Pushte",
    story:
      "Ek khaali boutique, purane mannequin kone mein khade hain, kuch ke haath toote hue. Jab tak tum dekhte ho, sab theek. Jaise hi nazar hati, kisi ka sar thoda sa mudta hai. Tumhare haath mein bas ek torch hai.",
    choices: [
      { id: "turn", text: "Peeth karke seedhe bahar ki taraf chal dena" },
      { id: "torch", text: "Torch unpar rakhke ulte pair bahar nikalna" },
      { id: "count", text: "Ek ek karke unko ginte rehna, andar hi khade rehna" },
    ],
    correct: "torch",
    passed: "Darwaza paar. Andar sab mannequin waise ke waise. Bas ek ka sar ab seedha hai.",
  },
  {
    id: "last-show",
    place: "Ansal Plaza, Andrews Ganj",
    title: "Aakhri Show",
    story:
      "1999 mein khula, Delhi ka pehla asli mall kehlaya. Aaj raat purane amphitheatre mein 'last show' chal raha hai, aur khaali seedhiyon par kisi ki bheed taaliyan baja rahi hai. Rangeen roshni, purane gaane. Mic par awaaz aati hai: 'Ek aur baar, encore!' Dil karta hai tum bhi taali baja do.",
    choices: [
      { id: "clap", text: "Tum bhi taali bajao, itna achcha show hai" },
      { id: "stay", text: "Encore tak ruk jao, kya pata aur achcha ho" },
      { id: "leave", text: "Taali mat bajao, encore se pehle chupchap nikal jao" },
    ],
    correct: "leave",
    passed:
      "Bahar guard chai pee raha hai. Muskuraake bola: 'Saab, 1999 ka show tha, aap thoda late ho gaye.' Tumne bhi muskuraa diya.",
  },
];
