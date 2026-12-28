// Every number that shapes how the ride feels lives here.
// Units: metres, seconds, radians, m/s^2 unless a comment says otherwise.
const deg = Math.PI / 180;

export const TUNE = {
  hz: 120,
  g: 9.81,

  // ---- legs: a spring between the board and the body ---------------------
  leg: {
    stand: 0.94,        // hip height over the board, standing
    crouch: 0.58,       // hip height, fully compressed
    reach: 1.04,        // longest the legs get before the board leaves the snow
    min: 0.30,          // bottomed out
    k: 150,             // spring, 1/s^2
    c: 15.5,            // damping, 1/s
    crouchRate: 9,      // how fast the crouch follows the thumb
    pump: 0.55,         // speed gained by extending while pressed into the snow
    maxAcc: 62,         // strongest push the legs can make
  },

  // ---- carving ------------------------------------------------------------
  carve: {
    sidecut: 8,         // m
    maxEdge: 62 * deg,
    curve: 1.4,         // thumb response: >1 gives finer control near centre
    edgeFreq: 13.5,     // how quickly the board rolls edge to edge
    edgeRate: 7.5,      // rad/s ceiling on that roll
    vRef: 14,           // speed where lean angle and turn force balance
    vPow: 0.38,         // how much harder the same lean pulls as speed rises
    yawFollow: 20,      // heading response while the edge holds
    yawSkid: 6,         // heading response once it has let go
    align: 0.55,        // pull of the nose back toward travel in a skid
    slipTau: 0.030,     // time for a holding edge to cancel sideways slip
    flatHold: 0.16,     // fraction of grip available with the base flat
    fullHold: 34 * deg, // edge angle where grip is fully developed
    loadPow: 0.72,      // grip vs how hard the board is pressed
    washout: 1.5,       // rad/s the tail swings round once grip is gone
    assistHold: 0.90,   // default assist: share of available grip a big lean may ask for
    assistOver: 1.14,   // ...and at the very end of thumb travel, enough to break loose
    warn: 0.80,         // demand/capacity where you begin to feel it go
    breakRate: 5.0,     // how fast grip fades past the limit
    recover: 3.8,       // how fast it comes back
    pivot: 2.1,         // rad/s of steering available when nearly stopped
  },

  // ---- board flex: pressure stored in a turn, released by the edge change --
  flex: {
    charge: 0.95,       // per second at 1 g of turning force
    hold: 1.15,         // seconds before an over-held turn starts to leak
    leak: 0.9,
    boost: 1.25,        // m/s along the board for a perfect release
    lift: 0.95,         // m/s of unweighting for a perfect release
    window: 0.42,       // seconds the energy survives a lazy edge change
  },

  // ---- throwing the board sideways ----------------------------------------
  slide: {
    angle: 76 * deg,
    rate: 10,
    edge: 34 * deg,
    plow: 0.55,         // extra braking, fraction of load
  },

  // ---- speed --------------------------------------------------------------
  drag: {
    stand: 0.0046,      // air drag / mass, upright
    tuck: 0.0024,       // fully crouched
    air: 0.0016,
  },

  // ---- pop ----------------------------------------------------------------
  pop: {
    base: 1.5,          // m/s from an unloaded flick
    load: 2.6,          // added by a full crouch
    flex: 0.7,          // added by stored flex
    lip: 1.0,           // added when timed at the lip
    lipLook: 0.32,      // seconds ahead that count as "at the lip"
    charge: 0.42,       // seconds of crouch to load the board fully
    auto: 0.42,         // share of the pop you get by just riding off loaded
  },

  // ---- air ----------------------------------------------------------------
  air: {
    spin: 4.9,          // rad/s from a full-lean takeoff, before the tuck
    spinYaw: 0.55,      // share of the carve's own rotation carried into the air
    flip: 3.7,          // rad/s from a full lean back or forward
    inertiaOpen: 1.32,
    inertiaTuck: 0.54,
    tuckRate: 7,
    minSpinAir: 0.45,   // shorter hops than this never spin
    minFlipAir: 0.95,
    assistTime: 0.62,   // seconds before landing that the assist helps line up
    assistYaw: 7.5,
    assistTilt: 6.0,
  },

  // ---- landing: judged on speed INTO the slope, never on height -----------
  land: {
    clean: 4.6,         // m/s into the slope
    sketchy: 8.6,
    crash: 12.8,
    powder: 0.55,       // extra tolerance in the deepest snow
    yawClean: 24 * deg,
    yawCrash: 62 * deg,
    tiltClean: 26 * deg,
    tiltCrash: 60 * deg,
  },

  // ---- edge catches -------------------------------------------------------
  catch: { slip: 3.1, edge: 9 * deg },

  // ---- snow: grip in g, drags as fractions of load ------------------------
  //                 mu     hold  skid  edgeDrag sink  plane rough  float  forgive
  snow: {
    powder:  { mu: 0.044, hold: 1.42, skid: 0.62, edgeDrag: 0.150, sink: 0.42, plane: 9.5, rough: 0.000, forgive: 1.0 },
    groomed: { mu: 0.040, hold: 2.18, skid: 0.66, edgeDrag: 0.150, sink: 0.00, plane: 1,    rough: 0.004, forgive: 0.0 },
    crust:   { mu: 0.052, hold: 1.36, skid: 0.52, edgeDrag: 0.170, sink: 0.12, plane: 9,    rough: 0.018, forgive: 0.1 },
    ice:     { mu: 0.014, hold: 0.44, skid: 0.20, edgeDrag: 0.060, sink: 0.00, plane: 1,    rough: 0.006, forgive: -0.15 },
    slush:   { mu: 0.092, hold: 1.66, skid: 0.90, edgeDrag: 0.185, sink: 0.10, plane: 10,   rough: 0.006, forgive: 0.45 },
    tracked: { mu: 0.052, hold: 1.40, skid: 0.62, edgeDrag: 0.160, sink: 0.05, plane: 8,    rough: 0.040, forgive: 0.2 },
  },
  powderDrag: 0.15,     // braking of a fully sunk board, fraction of g
  crustCell: 5.5,       // m, size of the plates that hold or break

  // ---- boards: multipliers on the above -----------------------------------
  boards: {
    allmtn: { name: 'All-mountain', note: 'Does everything, forgives a lot', sidecut: 1.00, hold: 1.00, edgeFreq: 1.00, glide: 1.00, sink: 1.00, pop: 1.00, spin: 1.00, skid: 1.00, flex: 1.00 },
    powder: { name: 'Powder',       note: 'Long nose, floats early, slow edge to edge', sidecut: 1.22, hold: 0.90, edgeFreq: 0.80, glide: 0.94, sink: 0.52, pop: 0.94, spin: 0.86, skid: 1.18, flex: 0.85 },
    carve:  { name: 'Carving',      note: 'Stiff and fast, bites hard, punishes a lazy skid', sidecut: 1.12, hold: 1.20, edgeFreq: 1.14, glide: 0.88, sink: 1.35, pop: 0.90, spin: 0.84, skid: 0.78, flex: 1.35 },
    park:   { name: 'Park',         note: 'Short and lively, spins quickly, chatters at speed', sidecut: 0.84, hold: 0.90, edgeFreq: 1.18, glide: 1.05, sink: 1.18, pop: 1.20, spin: 1.24, skid: 1.05, flex: 1.10 },
  },

  crash: { mu: 0.42, minTime: 1.1, maxTime: 3.4 },
  bodyRadius: 0.34,
  scoot: 3.2,           // m/s^2 of help when nearly stopped with the thumb down

  // ---- wind-loaded slopes -------------------------------------------------
  slab: {
    every: 0.40,        // share of runs on which a loaded slope can really go
    build: 0.28,        // tension per second just crossing loaded snow
    turn: 0.105,        // tension per m/s^2 of turning force, per second
    hit: 0.045,         // tension per m/s of landing impact
    warn: 0.42,         // the first whumpf
    speak: 1.8,         // the least time between that and a break
    grace: 1.5,         // seconds between the break and the slab moving
    vmax: 21.5,         // m/s, a straight-lined board is quicker
    life: 17,           // seconds before it runs out of energy
  },
};
export const SNOWS = ['powder', 'groomed', 'crust', 'ice', 'slush', 'tracked'];
