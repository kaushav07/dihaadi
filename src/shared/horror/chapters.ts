/**
 * "Raat ki Dilli: Nauvi Chitthi". Nine night chapters at places Delhi tells legends about.
 * They are folklore, told with respect for the heritage sites, never claims of fact. Each
 * chapter has one right choice; the lore to find it is in the story text.
 */
export type Choice = { id: string; text: string };
export type Chapter = {
  id: string;
  place: string;
  title: string;
  story: string;
  choices: readonly Choice[];
  /** The one right choice. Server side only: the view never sends it. */
  correct: string;
  /** Shown after the chapter is passed. */
  passed: string;
};

export const CHAPTERS: readonly Chapter[] = [
  {
    id: "kotla",
    place: "Feroz Shah Kotla",
    title: "Djinnon ki Chitthi",
    story:
      "Guruvaar ki raat, Kotla ke khandhar. Log yahan sachmuch djinnon ko chitthiyan likhte hain, diya jalate hain. Ek band chitthi mili, peeche tumhara naam likha hai: 'Aath jaagti jagah dekho, nauvi sunwai se pehle. Peeche mat dekhna.' Bahut si chitthiyan padi hain.",
    choices: [
      { id: "read", text: "Doosron ki chitthiyan padhna" },
      { id: "leave", text: "Apni chitthi aur ek diya rakho, bina padhe chal do" },
      { id: "take", text: "Chitthi jeb mein daal ke bhaag lo" },
    ],
    correct: "leave",
    passed: "Diya jal raha hai. Kahin door se kisi ne 'shukriya' kaha, ya shayad hawa thi.",
  },
  {
    id: "baoli",
    place: "Agrasen ki Baoli",
    title: "103 Seedhiyan",
    story:
      "Baoli ki 103 seedhiyan, neeche kala paani. Kehte hain paani aadmi ko bulata hai. Neeche se awaaz aati hai: 'Idhar aao, bas ek baar dekh lo...' Bhai, awaaz tumhare dost jaisi hai.",
    choices: [
      { id: "look", text: "Jhuk ke paani mein dekhna" },
      { id: "answer", text: "Naam pooch ke awaaz ko jawab dena" },
      { id: "walk", text: "Seedhe dekhte hue chadhte jao, paani ko mat dekho" },
    ],
    correct: "walk",
    passed: "Upar hawa mein thandak hai. Baoli bas patthar hai ab.",
  },
  {
    id: "khooni",
    place: "Khooni Darwaza",
    title: "Laal Boondein",
    story:
      "Raat ki baarish, Khooni Darwaze ki mehraab se laal boondein tapakti dikh rahi hain. Mehraab se koi tumhara naam pukarta hai, ek baar, phir dobara.",
    choices: [
      { id: "stop", text: "Ruk ke mehraab ki taraf dekhna" },
      { id: "keep", text: "Bina ruke chalte raho" },
      { id: "call", text: "Jawab mein zor se chillana" },
    ],
    correct: "keep",
    passed: "Peeche awaaz door hoti gayi. Aage chai ka thela jag raha hai.",
  },
  {
    id: "jamali",
    place: "Jamali Kamali",
    title: "Salaam",
    story:
      "Mehrauli Archaeological Park mein Jamali Kamali ki masjid aur maqbara. Log kehte hain andar jo bina izzat ke ghuse, use kahin se thappad padta hai. Andhera hai aur koi dikhta nahi.",
    choices: [
      { id: "joke", text: "Mazaak mein dar ko hansi mein udana" },
      { id: "salaam", text: "Dheere se 'salaam' kehna aur haath saaf dikhte rakhna" },
      { id: "touch", text: "Deewar chhoo ke selfie lena" },
    ],
    correct: "salaam",
    passed: "Hawa naram ho gayi. Thappad nahi pada, bas ek halki si muskurahat si lagi.",
  },
  {
    id: "bhuli",
    place: "Bhuli Bhatiyari ka Mahal",
    title: "Sunset ke Baad Gate",
    story:
      "Jhandewalan ke paas Ridge ka jungle. Mahal ka gate 'sunset ke baad band'. Kehte hain andar Bhuli Bhatiyari ki kahani ghoomti hai. Ek chowkidar torch liye baitha hai.",
    choices: [
      { id: "jump", text: "Gate phand ke andar chale jaana" },
      { id: "ask", text: "Chowkidar se ijaazat maangna aur raste par hi rehna" },
      { id: "shortcut", text: "Jungle ke andar shortcut lena" },
    ],
    correct: "ask",
    passed: "Chowkidar ne sar hilaya: 'Theek hai, raste se jaana.' Chai ki khushboo aayi.",
  },
  {
    id: "sanjayvan",
    place: "Sanjay Van, Mehrauli",
    title: "Bargad ke Neeche",
    story:
      "Sanjay Van ke ghane bargad. Log kehte hain wahan safed kapdon mein ek aurat dikhti hai aur gayab ho jaati hai. Wo ishaara karti hai: 'Aao, idhar aao.' Trail se alag ek pagdandi jati hai.",
    choices: [
      { id: "follow", text: "Uske peeche pagdandi par chale jaana" },
      { id: "thread", text: "Bargad par ek dhaaga baandhna aur trail par aage badhna" },
      { id: "shout", text: "Torch se uske chehre par roshni daalna" },
    ],
    correct: "thread",
    passed: "Dhaaga hawa mein halka hila. Trail par aage ek morni ne awaaz di.",
  },
  {
    id: "lothian",
    place: "Lothian Cemetery",
    title: "Sipahi",
    story:
      "Kashmere Gate ke paas Lothian Cemetery. Kehte hain raat ko ek bina sar wala sipahi gashti karta hai, purani wardi mein, kadam ek jaise. Tumhari taraf aa raha hai.",
    choices: [
      { id: "run", text: "Daud kar bhaag jaana" },
      { id: "salute", text: "Salute karna aur ek taraf hat jaana, bhaagna nahi" },
      { id: "block", text: "Raaste mein darte hue khade rehna" },
    ],
    correct: "salute",
    passed: "Kadam tumhare paas se guzar gaye, ek halki si 'jai hind' jaisi hawa chali.",
  },
  {
    id: "cantt",
    place: "Delhi Cantonment ki Sadak",
    title: "Lift Chahiye",
    story:
      "Cantonment ki sunsaan sadak, raat ke teen baje. Ek safed kapdon wali aurat haath dikha ke lift maangti hai. Rear-view mein dekhoge toh... log kehte hain mat dekhna.",
    choices: [
      { id: "stop", text: "Gaadi rok ke lift dena" },
      { id: "mirror", text: "Chalte hue rear-view mein dekhna" },
      { id: "drive", text: "Na rukna, na mirror dekhna, bas chalte jaana" },
    ],
    correct: "drive",
    passed: "Sadak ke aakhir par chai ka thela. Ghadi mein subah paune char baj rahe hain.",
  },
  {
    id: "karkardooma",
    place: "Karkardooma Court, East Delhi",
    title: "Raat ki Sunwai",
    story:
      "Khaali courtroom, raat ke baarah baje. 2014 mein khabrein aayi thin: CCTV mein ek safed parchhai, raat ko computer khud on hone ki baatein, aur paranormal investigators bulaye gaye. Aaj ek monitor jhilmila raha hai, saare computers jaag gaye hain, aur ek awaaz case pukarti hai: 'Djinn ka maamla...' Phir teen baar naam pukara jaayega.",
    choices: [
      { id: "first", text: "Pehli awaaz par 'Haazir' kehna" },
      { id: "third", text: "Sirf teesri baar jab TUMHARA apna naam pukara jaaye, tab 'Haazir' kehna" },
      { id: "silent", text: "Chup rehna, kisi baar jawab nahi dena" },
    ],
    correct: "third",
    passed:
      "Teesri baar tumhara naam. 'Haazir.' Sab computers band. Agle din IT wale ne kaha: wiring ka issue tha. Tumne chitthi dekhi, wiring ne nahi.",
  },
];

export const CHAPTER_COUNT = CHAPTERS.length;
