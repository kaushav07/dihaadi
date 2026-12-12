/**
 * Tile ids in the shared tileset (see docs/art-pipeline.md). Ids 0-11 belong to the Tiled rooms;
 * 12-63 are outdoor, 64-103 furnish the generated interiors and 104 onward the offices.
 * Tiles marked "overlay" are transparent around the object and go on the deco layer.
 */
export const T = {
  road: 12,
  roadDashH: 13,
  roadDashV: 14,
  zebra: 15,
  footpath: 16,
  plaza: 17,
  grass: 18,
  grassTufts: 19,
  flowers: 20,
  water: 21,
  /** Overlay. */
  tree: 22,
  /** Overlay. */
  bush: 23,
  /** Overlay. */
  fence: 24,
  wallCream: 25,
  wallPink: 26,
  wallBlue: 27,
  roofRed: 28,
  roofTerrace: 29,
  roofGreen: 30,
  /** Overlay, on a terrace roof. */
  waterTank: 31,
  /** Overlay. */
  houseDoor: 32,
  /** Overlay. */
  window: 33,
  /** Overlay. */
  chaiAwning: 34,
  /** Overlay. */
  kiranaAwning: 35,
  /** Overlay. */
  cafeAwning: 36,
  /** Overlay. */
  signboard: 37,
  glass: 38,
  glassTeal: 39,
  /** Overlay. */
  glassDoor: 40,
  stationWall: 41,
  /** Overlay. */
  metroSign: 42,
  /** Overlay. */
  lamp: 43,
  /** Overlay. */
  bench: 44,
  /** Overlay; the auto faces left, so this tile is on the left. */
  autoFront: 45,
  /** Overlay. */
  autoBack: 46,
  /** Overlay. */
  foodTable: 47,
  towerRoof: 48,
  stationRoof: 49,
  boundaryWall: 50,
  pothole: 51,
  /** Overlay. */
  shopWindow: 52,
  /** Overlay. */
  shopDoor: 53,
  /** Overlay. */
  awningRed: 54,
  /** Overlay. */
  awningGreen: 55,
  /** Overlay. */
  awningBlue: 56,
  /** Overlay. */
  awningYellow: 57,
  hotelWall: 58,
  /** Overlay. */
  hotelDoor: 59,
  mallWall: 60,
  cinemaWall: 61,
  /** Overlay. */
  marquee: 62,
  /** Overlay. */
  plantPot: 63,
  // Ids 64 onward: floors and furniture for generated interiors.
  floorWood: 64,
  floorChecker: 65,
  carpetRed: 66,
  marble: 67,
  interiorWall: 68,
  /** Overlay. */
  counter: 69,
  /** Overlay. */
  coffeeMachine: 70,
  /** Overlay. */
  fryer: 71,
  /** Overlay. */
  menuBoard: 72,
  /** Overlay. */
  table: 73,
  /** Overlay. */
  chair: 74,
  /** Overlay. */
  sofa: 75,
  /** Overlay. */
  bookshelf: 76,
  /** Overlay. */
  displayCase: 77,
  /** Overlay. */
  receptionDesk: 78,
  /** Overlay. */
  barCounter: 79,
  /** Overlay. */
  barStool: 80,
  rug: 81,
  cinemaScreen: 82,
  /** Overlay. */
  cinemaSeats: 83,
  /** Overlay. */
  cubicle: 84,
  /** Overlay. */
  deskPod: 85,
  glassWall: 86,
  /** Overlay. */
  whiteboard: 87,
  /** Overlay. */
  beanBag: 88,
  /** Overlay. */
  pingPong: 89,
  /** Overlay. */
  pantry: 90,
  /** Overlay. */
  serverRack: 91,
  /** Overlay. */
  boxes: 92,
  /** Overlay. */
  shelf: 93,
  /** Overlay. */
  liftDoors: 94,
  escalator: 95,
  /** Overlay. */
  tandoor: 96,
  /** Overlay. */
  plasticTable: 97,
  carpetBlue: 98,
  concrete: 99,
  /** Overlay. */
  exitDoor: 100,
  /** Overlay. */
  plaque: 101,
  /** Overlay. */
  backBar: 102,
  /** Overlay. */
  snackCounter: 103,
  // Ids 104 onward: offices.
  /** Overlay, on the top wall. */
  officeWindow: 104,
  /** Overlay: desk, monitor, keyboard, low partition behind. */
  workstation: 105,
  /** Overlay. */
  workstationMug: 106,
  /** Overlay. */
  officeChair: 107,
  /** Overlay; joins side by side. */
  confTable: 108,
  /** Overlay, on a wall. */
  wallTv: 109,
  /** Overlay, walk-through, in a glass wall. */
  glassDoorIn: 110,
  brandWall: 111,
  /** Overlay. */
  printer: 112,
  /** Overlay. */
  waterCooler: 113,
  /** Overlay. */
  chaiCounter: 114,
  /** Overlay. */
  foosball: 115,
  /** Overlay, in a wall. */
  washroomDoor: 116,
  carpetGrey: 117,
  carpetGreen: 118,
  carpetOrange: 119,
  /** Overlay. */
  managerDesk: 120,
  /** Overlay, in a wall. */
  serverDoor: 121,
  /** Overlay. */
  turnstile: 122,
  /** Overlay, over a shut shop's door. */
  shutter: 123,
  /** Overlay. */
  suitcase: 124,
  /** Overlay, on a wall. */
  noticeBoard: 125,
  /** Overlay. */
  cafeteriaTable: 126,
  /** Overlay. */
  visitorSofa: 127,
  // Ids 128-143 are left free for other work; 144 onward: markets and landmarks (zones).
  /** Overlay: a market stall, goods on a table under a striped awning, in five colours. */
  stallRed: 144,
  /** Overlay. */
  stallBlue: 145,
  /** Overlay. */
  stallYellow: 146,
  /** Overlay. */
  stallGreen: 147,
  /** Overlay. */
  stallPink: 148,
  /** Overlay. */
  clothesRack: 149,
  /** Overlay. */
  shoePile: 150,
  /** Overlay. */
  jewelleryTray: 151,
  /** Overlay. */
  chaatCart: 152,
  /** Overlay. */
  momoSteamer: 153,
  /** Overlay. */
  juiceCart: 154,
  /** Overlay. */
  bookPile: 155,
  /** Overlay. */
  spiceSacks: 156,
  /** Overlay. */
  phoneCoverBoard: 157,
  /** Overlay: a blue tarp stretched over a stall. */
  tarpRoof: 158,
  /** Overlay: a yellow and black police barricade. */
  crowdBarrier: 159,
  /** Overlay. */
  cycleRickshaw: 160,
  /** Dusty, worn market paving. */
  marketFloor: 161,
  /** Overlay. */
  utensilStack: 162,
  /** Overlay: marigold garlands hanging. */
  garlandStall: 163,
  /** Overlay: earphones, chargers and cables. */
  gadgetTable: 164,
  /** Overlay: rugs, brass and little Buddhas. */
  handicraftStall: 165,
  /** Overlay. */
  sweetsCounter: 166,
  /** Overlay. */
  chaiCart: 167,
  sandstoneWall: 168,
  /** Crenellated top of a fort wall. */
  rampart: 169,
  marbleWall: 170,
  dome: 171,
  /** Overlay, in a wall. */
  archway: 172,
  /** Overlay. */
  ruinPillar: 173,
  /** A charbagh water channel; nobody walks in it. */
  waterChannel: 174,
  /** Overlay. */
  fountain: 175,
  gravelPath: 176,
  dirtTrail: 177,
  /** Walkable, Pokemon-route tall grass. */
  tallGrass: 178,
  /** Overlay. */
  rock: 179,
  /** A wall of thick canopy. */
  denseTrees: 180,
  /** A rocky ledge on a hill. */
  ledge: 181,
  /** Deep water; nobody walks in it. */
  lakeWater: 182,
  /** Overlay, on water. */
  boat: 183,
  jetty: 184,
  /** Overlay. */
  reeds: 185,
  ghatSteps: 186,
  templeWall: 187,
  /** A temple spire, as roof. */
  shikhara: 188,
  goldDome: 189,
  churchWall: 190,
  /** Overlay. */
  shoeStand: 191,
  /** Overlay. */
  langarCounter: 192,
  /** Overlay. */
  iceCreamCart: 193,
  /** Overlay. */
  balloons: 194,
  picnicMat: 195,
  pylon: 196,
  bridgeDeck: 197,
  /** Overlay. */
  railing: 198,
  /** Overlay. */
  eternalFlame: 199,
  /** Overlay: an open arch in the boundary wall, the way into a zone or out of one. */
  zoneGate: 200,
  hedge: 201,
  /** Mowed lawn in stripes. */
  lawn: 202,
  /** Overlay. */
  statue: 203,
  sandstoneFloor: 204,
  // Ids 208-223 are left free for other work; 224 onward: the look of each district.
  /** Old Delhi: lime-washed haveli wall, ochre. */
  haveliWall: 224,
  /** Faded maroon haveli wall. */
  haveliWallRed: 225,
  /** A flat haveli roof with a parapet, clutter and a kite or two. */
  haveliRoof: 226,
  /** Overlay, on a wall: a carved jharokha balcony. */
  jharokha: 227,
  /** Overlay: an arched, studded wooden door. */
  archDoor: 228,
  /** Old stone lane paving. */
  cobbles: 229,
  /** Overlay, walk-through: a tangle of overhead wires. */
  wires: 230,
  /** Overlay: an electric pole, transformer and wire bundle. */
  electricPole: 231,
  /** Lutyens: whitewashed bungalow wall with a pilaster. */
  bungalowWall: 232,
  /** A hipped bungalow roof in terracotta. */
  bungalowRoof: 233,
  /** Overlay: a huge neem. */
  neemTree: 234,
  /** Overlay: a jamun, berries and all. */
  jamunTree: 235,
  /** Overlay: a tall, narrow ashoka. */
  ashokaTree: 236,
  /** Overlay: a gulmohar in red flower. */
  gulmohar: 237,
  /** Gurugram: mirrored blue glass. */
  mirrorGlass: 238,
  /** Overlay: an elevated metro pillar. */
  viaductPillar: 239,
  /** Overlay, walk-through: the metro viaduct's deck overhead. */
  viaductDeck: 240,
  /** Ghaziabad: a builder-floor facade, tiled. */
  builderWall: 241,
  /** Overlay, on a wall: a grilled balcony with washing out. */
  balcony: 242,
  /** Faridabad: corrugated metal shed wall. */
  shedWall: 243,
  /** A sawtooth factory roof. */
  shedRoof: 244,
  /** Overlay, on a roof: a smoking chimney. */
  chimney: 245,
  /** Overlay; the truck faces left, so this tile is on the left. */
  truckFront: 246,
  /** Overlay. */
  truckBack: 247,
  /** Overlay: a sliding steel factory gate. */
  factoryGate: 248,
  /** Dwarka: a society's boundary wall with coping. */
  societyWall: 249,
  /** Overlay: a boom barrier across a society gate, solid (the gate beside it is the way in). */
  boomBarrier: 250,
  /** Overlay: a guard cabin. */
  guardCabin: 251,
  /** A CGHS apartment facade, brick and cream. */
  apartmentWall: 252,
  /** Overlay, on a wall: a coaching-centre flex board. */
  coachingBoard: 253,
  /** Overlay. */
  eRickshaw: 254,
  /** Overlay. */
  atm: 255,
  /** Overlay: a DTC bus shelter. */
  busStop: 256,
  /** Overlay. */
  paanShop: 257,
  /** Overlay: a green sector and block sign. */
  sectorSign: 258,
  /** Red interlocking pavers. */
  redPavers: 259,
  /** Dry, dusty grass. */
  dryGrass: 260,
  /** Packed dirt with tyre tracks. */
  dust: 261,
  /** Connaught Place: a white colonnade. */
  colonnade: 262,
  /** ITO: grey government concrete with ribbon windows. */
  concreteWall: 263,
  /** Overlay: a vegetable thela. */
  handcart: 264,
  /** Overlay: a milk booth (Mother Dairy), left half with the badge. */
  milkBooth: 268,
  /** Overlay: the milk booth's counter window, right half. */
  milkBoothCounter: 269,
  /** Overlay: a medical store kiosk, left half with the green cross. */
  chemistBooth: 270,
  /** Overlay: the medical store's glass counter, right half. */
  chemistBoothCounter: 271,
  /** Mall floors: cream polish, granite, warm beige check, and a dead mall's dusty floor. */
  mallFloorPearl: 272,
  mallFloorGranite: 273,
  mallFloorBeige: 274,
  mallFloorDusty: 275,
  /** A marble medallion in the atrium floor (walkable). */
  atriumInlay: 276,
  /** Solid: a lit shop window with mannequins. */
  storefront: 277,
  /** Solid: the dark sign band over a row of shops. */
  fascia: 278,
  /** Solid: a shutter with a red TO LET notice. */
  shutterToLet: 279,
  /** Overlay you walk through: the frisking gate (metal detector) at a mall's door. */
  metalDetector: 280,
  /** Overlay: the bag scanner beside the frisking gate. */
  bagScanner: 281,
  /** Overlay: a food court counter. */
  foodStall: 282,
  /** Overlay: a mannequin on a stand. */
  mannequin: 283,
  /** Overlay: a movie poster in a lit frame. */
  moviePoster: 284,
  /** Overlay you walk on: dust and cobwebs. */
  cobweb: 285,
  /** Overlay: a kiosk cart in the aisle. */
  kiosk: 286,
  /** Overlay: the cinema box office window. */
  boxOffice: 287,
  /** Mall shops (solid): a rail of shirts, a wall of shoes, a gadget table, a glass beauty counter. */
  shopRack: 288,
  shoeWall: 289,
  gadgetDisplay: 290,
  beautyCounter: 291,
  /** Solid: a tall bookshelf of coloured spines. */
  mallBookshelf: 292,
  /** Solid: a trial room with its curtain drawn. */
  trialRoom: 293,
  /** Solid: the checkout counter with a card machine. */
  till: 294,
  /** Shop floors: light wood planks and glossy white. */
  shopFloorWood: 295,
  shopFloorWhite: 296,
  /** The cinema lobby's maroon carpet. */
  cinemaCarpet: 297,
  /** Cinema seats from behind: empty, someone in it, a recliner. */
  cinemaSeat: 298,
  cinemaSeatTaken: 299,
  recliner: 300,
  /** Solid: the silver screen. */
  screen: 301,
  /** Solid: the hall's dark padded wall. */
  hallWall: 302,
  /** Solid: the glowing EXIT sign. */
  exitSign: 303,
  /** The hall's dark floor with a step light. */
  aisleStep: 304,
  /** Solid: the popcorn machine and the candy counter. */
  popcornMachine: 305,
  candyCounter: 306,
  /** Solid: the digital showtime board. */
  showtimeBoard: 307,
  /** Solid: a full-length mirror, a SALE standee, a pile of shopping bags. */
  mirror: 308,
  saleSign: 309,
  shoppingBags: 310,
  /** Solid: a toy shelf, a wall of TVs, a perfume shelf. */
  toyShelf: 311,
  tvWall: 312,
  perfumeShelf: 313,
  /** The hall's padded double door. */
  hallDoor: 314,
  /** Solid: a bare rail (a dying shop) and a display under a dust sheet. */
  emptyRack: 315,
  dustSheet: 316,
  /** Walkable overlay: the projector's light across the floor. */
  projectorBeam: 317,
  /** Walkable: the aisle runner and the dark hall floor. */
  aisleRunner: 318,
  hallFloor: 319,
  /** Overlay you walk on: a rain puddle on a waterlogged road. */
  puddle: 320,
  /** Overlay you walk on: a puddle with rings from the rain. */
  puddleRipple: 321,
  /** Overlay: a winter bonfire, logs and flames. */
  bonfire: 322,
  /** Overlay: a moongphali and gajak cart with a smoking pan. */
  cartMoongphali: 323,
  /** Overlay: a gola and nimbu pani cart, ice block and bottles. */
  cartGola: 324,
  /** Overlay: a bhutta and pakode cart under a big umbrella. */
  cartBhutta: 325,
  /** Overlay: a flower basket of gajre and marigolds. */
  cartPhool: 326,
  /** Overlay: a shakarkandi cart with a coal angithi. */
  cartShakarkandi: 327,
  /** Overlay in the sky: a patang. */
  kite: 328,
  /** Overlay: a string of Diwali lights. */
  stringLights: 329,
  /** Overlay you walk on: a rangoli with diyas. */
  rangoli: 330,
  /** Overlay: a marigold garland strung across. */
  marigoldGarland: 331,
  /** Overlay you walk on: a splash of Holi colour. */
  colourSplash: 332,
  /** Overlay: a Durga Puja pandal's gate. */
  pandal: 333,
  /** Overlay: Ravan's head, the top of the effigy. */
  effigyTop: 334,
  /** Overlay: Ravan's body, the bottom of the effigy. */
  effigyBottom: 335,
  /** Overlay: a Christmas star lantern. */
  starLantern: 336,
  /** Overlay: tricolour bunting. */
  tirangaBunting: 337,
  /** Overlay: an Eid lantern with a crescent. */
  eidLantern: 338,
  /** Overlay you walk on: a Chhath ghat step with a soop of fruit. */
  ghat: 339,
  /** Overlay: the big screen at a dhaba, left half. */
  bigScreenLeft: 340,
  /** Overlay: the big screen, right half (the score). */
  bigScreenRight: 341,
  /** Overlay: a dharna banner on two poles. */
  dharnaBanner: 342,
  /** Overlay: a street magician's little table and hat. */
  magicTable: 343,
  /** Overlay: the baraat's decorated ghodi. */
  ghodi: 344,
  /** Overlay: a band-baaja drum and trumpet. */
  bandBaaja: 345,
  /** Overlay: a white convoy car, front half. */
  convoyFront: 346,
  /** Overlay: a convoy car, back half. */
  convoyBack: 347,
  /** Overlay: a saffron kirtan flag on a pole. */
  kirtanFlag: 348,
  /** Overlay: a police barricade. */
  barricade: 349,
  /** Overlay: a festival stall with a marigold canopy. */
  festivalStall: 350,
  /** Overlay: a chai kettle on an angithi. */
  angithi: 351,
  // Transport, 352-383:
  /** Overlay: a petrol pump dispenser; face it to fill up. */
  fuelPump: 352,
  /** Overlay: the pump's price board. */
  fuelBoard: 353,
  /** Overlay: a paid parking sign. */
  parkingSign: 354,
  /** Buses for the ride animation, front then back: DTC red AC, cluster orange AC, DTC green CNG, cluster red CNG. */
  busRedAcFront: 355,
  busRedAcBack: 356,
  busOrangeAcFront: 357,
  busOrangeAcBack: 358,
  busGreenCngFront: 359,
  busGreenCngBack: 360,
  busRedCngFront: 361,
  busRedCngBack: 362,
  /** The Player's scooter, front then back. */
  scooterFront: 363,
  scooterBack: 364,
  /** The Player's car, front then back. */
  carFront: 365,
  carBack: 366,
  /** The passenger bench behind an e-rickshaw (eRickshaw is its front). */
  eRickshawBack: 367,
  /** Friends' adda, drawn beside a friend in the street: a red plastic chair. */
  addaChair: 416,
  /** Friends' adda: a stool with two kulhads of chai. */
  addaStool: 417,
  // 528-559: walking links between streets, and a Sunday at India Gate.
  /** A gap in a street's boundary wall, paved through: walk on to the place next door. */
  walkExit: 528,
  /** A green Delhi direction board on a pole, beside a walking exit. */
  walkSign: 529,
  /** A Thandi Sadak ice-cream cart: white box on a tricycle, red stripe, its own snowflake-cone emblem. */
  thandiCart: 530,
  // Office life (ids 592-623): the hub's own office buildings and what happens in them.
  /** Overlay: a standing desk (Gurugram glass towers). */
  standingDesk: 592,
  /** Overlay: a ping-pong table, left half with a paddle, and right half. */
  pingPongLeft: 593,
  pingPongRight: 594,
  /** Overlay: an old teak desk with a green blotter (a Connaught Place office). */
  oldDesk: 595,
  /** Solid: CP's white colonnade, seen from the balcony (on the bottom wall). */
  colonnadeView: 596,
  /** Overlay: a wrought-iron balcony railing. */
  balconyRailing: 597,
  /** Solid: a tall arched window in a heritage wall. */
  archWindow: 598,
  /** Overlay: the biometric attendance machine, where you punch in. */
  biometric: 599,
  /** Overlay: a birthday cake on the pantry table. */
  birthdayCake: 600,
  /** Overlay: a fire extinguisher. */
  fireExtinguisher: 601,
  /** Overlay: Diwali mithai boxes and a diya on a table. */
  mithaiBox: 602,
  /** Ground: heritage terrazzo. */
  terrazzo: 603,
  /** Solid: exposed brick with a neon squiggle (startup lofts). */
  neonBrick: 604,
  /** Overlay: the tea-coffee vending machine of every IT park pantry. */
  chaiVending: 605,
  /** Overlay: the fire assembly point board. */
  assemblyPoint: 606,
  /** Overlay: your own desk, name plate and mug. */
  myDesk: 607,
  // Bazaars by district (feat-bazaar-locals), 624-655. Overlays unless marked ground.
  /** Sarojini Nagar: a heap of export-surplus clothes on a tarp. */
  exportHeap: 624,
  /** Sarojini Nagar: a pegboard of folded tees under a "Rs 100" card. */
  teeBoard: 625,
  /** Karol Bagh: a mannequin in a red-and-gold lehenga. */
  lehengaMannequin: 626,
  /** Karol Bagh: a rail of sherwanis and achkans. */
  sherwaniRack: 627,
  /** Gaffar Market: a wall of phone covers, cables and tempered glass packets. */
  accessoryWall: 628,
  /** Lajpat Nagar: bolts of suit fabric and dupattas stacked on a takht. */
  suitBolts: 629,
  /** Lajpat Nagar: a mehendi artist's stool, cones and a design book. */
  mehendiStool: 630,
  /** Lajpat Nagar: a dahi bhalle thela with its big steel paraat. */
  dahiBhalleCart: 631,
  /** Khari Baoli: cones of red chilli, haldi and dhaniya in wide pans. */
  spiceMounds: 632,
  /** Khari Baoli: open gunny sacks of dry fruits and nuts. */
  dryFruitSacks: 633,
  /** Dariba Kalan: a glass counter of silver payal and rings. */
  silverCounter: 634,
  /** Kinari Bazaar: reels of gota, zari and lace hanging in a row. */
  kinariReels: 635,
  /** Paranthe Wali Gali: a big iron tawa with parathas. */
  parathaTawa: 636,
  /** Chandni Chowk: a jalebi kadhai, the coil going in. */
  jalebiKadhai: 637,
  /** Janpath: a board of hanging jhumkas. */
  jhumkaBoard: 638,
  /** Janpath / Tibetan Market: a stack of embroidered bags and jholas. */
  bagStack: 639,
  /** Tibetan Market: a stall with prayer flags strung over it. */
  prayerFlagStall: 640,
  /** Nehru Place: a counter of laptops with price slips. */
  laptopCounter: 641,
  /** Nehru Place: a repair bench, an open laptop and a soldering iron. */
  repairBench: 642,
  /** Nehru Place: a stack of refurbished laptops and boxed keyboards. */
  refurbStack: 643,
  /** Atta Market: a rack of kurtis and kids' clothes. */
  kurtiRack: 644,
  /** Galleria: a cafe table under a parasol. */
  cafeParasol: 645,
  /** Ground: Old Delhi's worn stone paving. */
  marketFloorStone: 646,
  /** Ground: Sarojini's patched brick-and-concrete lanes. */
  marketFloorBrick: 647,
  /** Ground: Galleria's clean square tiles. */
  marketFloorTile: 648,
  /** A blue tarp awning on bamboo (Sarojini). */
  awningTarpBlue: 649,
  /** A maroon-and-gold wedding-shop awning (Karol Bagh). */
  awningWedding: 650,
  /** A saffron-striped awning (Chandni Chowk). */
  awningSaffron: 651,
  /** A prayer-flag-striped awning (Tibetan Market, Majnu ka Tilla). */
  awningFlags: 652,
  /** A porter's thela loaded with sacks (Khari Baoli). */
  loadedThela: 653,
  /** A hand-painted "Rs 100 Rs 200 Rs 300" price board on a stand. */
  priceBoard: 654,
  /** Sacks stacked at a wholesaler's door. */
  sackPile: 655,
} as const;

/**
 * Overlays that hang overhead (wires, the metro viaduct's deck): walk-through, and drawn above
 * the Player and the NPCs, who pass underneath.
 */
export const OVERHEAD_TILES: ReadonlySet<number> = new Set([T.wires, T.viaductDeck]);

/** Sheets in npcs.png, left to right. */
export const NPC_SPRITES = {
  aunty: 0,
  uncle: 1,
  officeGuy: 2,
  guard: 3,
  student: 4,
  officeWoman: 5,
  // Sheets 6 and 7 are left blank for other work.
  hawker: 8,
  tourist: 9,
  jogger: 10,
  priest: 11,
  peacock: 12,
  monkey: 13,
  nilgai: 14,
  deer: 15,
  duck: 16,
  dog: 17,
  cow: 18,
  kid: 19,
  cat: 20,
  pigeon: 21,
  dogBlack: 22,
  dogWalker: 23,
  // Locals by area (feat-bazaar-locals):
  /** Cycle-rickshaw wallah: vest, gamchha on the head. Chandni Chowk. */
  rickshawWallah: 24,
  /** Palledar (porter): red shirt, a sack on the head. Khari Baoli. */
  porter: 25,
  /** UPSC aspirant: kurta, specs, a sheaf of notes. Mukherjee Nagar. */
  aspirant: 26,
  /** Coaching-centre pamphlet guy: bright shirt, a stack of flyers. */
  coachingTout: 27,
  /** Gym bro: tank top, shaker bottle. West Delhi. */
  gymBro: 28,
  /** Punjabi aunty: phulkari dupatta, bright suit. West Delhi. */
  punjabiAunty: 29,
  /** Techie: polo, lanyard, laptop backpack. Cyber City, Sector 62. */
  techie: 30,
  /** DU student: kurta over jeans, a jhola. North Campus. */
  duStudent: 31,
  /** Office folk on a chai break, kulhad in hand. */
  chaiBreak: 32,
} as const;

/** How many sheets npcs.png holds. */
export const NPC_SPRITE_COUNT = 33;
