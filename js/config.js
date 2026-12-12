/* Konstanten der App: Seitengrösse, Paletten, Papierarten, Werkzeugstärken */

/** Seitenkoordinaten sind auf 1000 × 1414 normalisiert (A4-Verhältnis). */
export const PW = 1000;
export const PH = 1414;

/**
 * Auflösung der Seiten-Canvas: Bildschirm-Pixeldichte × Pinch-Zoom, aber begrenzt,
 * damit das iPad nicht zu viel Speicher braucht (Safari erlaubt max. ~16.7 Mio. Pixel pro Canvas).
 */
export const MAX_SCALE = 3;
export const MAX_PIXELS = 16e6;

/** Abstand der Stützpunkte beim Glätten der Stiftstriche (in Seiteneinheiten) */
export const SMOOTH_STEP = 2.5;

/**
 * Glättung der Stifteingabe gegen Zittern (smooth.js, Einstellung pref.smooth): pro Stufe
 * `min` = Grenzfrequenz in Hz beim Stillstand, `beta` = Zuwachs pro Seiteneinheit/s Geschwindigkeit.
 * Stufe 0 = aus, 1 = leicht, 2 = stark.
 */
export const SMOOTH = [null, { min: 3, beta: 0.02 }, { min: 2, beta: 0.01 }];
export const SMOOTH_NAMES = ['Aus', 'Leicht', 'Stark'];
/** Grenzfrequenz (Hz) für die geglättete Geschwindigkeit */
export const SMOOTH_DCUT = 5;
/** Beim Absetzen: ist der echte Endpunkt weiter weg (Seiteneinheiten), wird er angehängt */
export const SMOOTH_CATCH = 1.5;

export const COVERS = ['#2f5bea', '#1f8a4c', '#d33a2c', '#e08a00', '#8a4fd6', '#2a3038'];
export const INK = ['#1d1d1f', '#2f5bea', '#d33a2c', '#1f8a4c', '#8a4fd6', '#e08a00'];
export const HL = ['#ffe14d', '#7cf0a0', '#ff8fc7', '#7cc8ff', '#ffb347'];

/** Papierarten: Schlüssel → Bezeichnung */
export const TPL = { blank: 'Leer', lined: 'Liniert', grid: 'Kariert', dots: 'Punkte' };

/**
 * Abstand von Linien, Karos und Punkten (Seiteneinheiten; 1000 = 210 mm), wählbar pro Seite (`p.gap`).
 * Fehlt `gap` (ältere Seiten), gilt der frühere Abstand GAP_DEFAULT. Erlaubt beim Import: GAP_RANGE.
 */
/** Auswählen: so viel (Seiteneinheiten) vom Rahmen bleibt beim Verschieben mindestens auf der Seite */
export const SEL_KEEP = 20;

export const GAPS = [24, 33, 42, 52];
export const GAP_DEFAULT = { lined: 42, grid: 40, dots: 40 };
export const GAP_RANGE = [10, 120];
/** Abstand in mm für die Anzeige */
export const gapMm = (g) => Math.round((g * 210) / PW);

/** Strichstärken pro Werkzeug: drei Schnellwahl-Stufen (Seiteneinheiten, Seite 1000 breit) */
export const SIZES = { pen: [1.8, 3.2, 6], hl: [14, 22, 34], er: [8, 18, 36] };

/** Bereich und Schrittweite des Schiebereglers für die Stärke: [min, max, Schritt] */
export const WIDTH_RANGE = { pen: [0.6, 16, 0.1], hl: [6, 70, 1], er: [4, 90, 1] };

/** Formen: Arten im Formen-Werkzeug */
export const SHAPES = ['line', 'tri', 'rect', 'circle'];
/** Form erkennen, wenn der Stift am Ende eines Strichs so lange still steht (ms) … */
export const SHAPE_HOLD_MS = 600;
/** … und sich dabei höchstens so weit bewegt (Bildschirm-Pixel) */
export const SHAPE_HOLD_TOL = 4;

/**
 * Bilder werden beim Einfügen immer zu JPEG und höchstens so gross wie eine A4-Seite bei IMG_DPI
 * (200 dpi = 1654 × 2339 Pixel); grösser kann ein Bild auf der Seite ohnehin nicht werden.
 */
export const IMG_DPI = 200;
export const IMG_QUALITY = 0.85;
/** PDF-Export: Bilder in der Grösse, in der sie auf der Seite stehen, bei PDF_IMG_DPI, als JPEG */
export const PDF_IMG_DPI = 200;
export const PDF_IMG_QUALITY = 0.8;
/** PDF-Export: Umriss der Stiftstriche vereinfachen, Abweichung höchstens so viele Seiteneinheiten (~0.02 mm) */
export const PDF_SIMPLIFY = 0.1;
/** Neue Bilder höchstens so breit bzw. hoch (Anteil der Seite); kleinste Grösse beim Verkleinern (Seiteneinheiten) */
export const IMG_FIT = 0.6;
/** PDF-Import: ab so vielen Seiten wird vorher nachgefragt */
export const PDF_IMPORT_ASK = 50;
export const IMG_MIN = 40;

/** Höchstens so viele eigene Farben pro Werkzeug (die älteste fällt weg) */
export const CUSTOM_MAX = 6;

export const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2];

export const HEX = /^#[0-9a-f]{6}$/i;

/** Erinnerung an die Gesamtsicherung: nach so vielen Tagen mit Änderungen; «Später» vertagt um so viele Tage */
export const BACKUP_EVERY_DAYS = 7;
export const BACKUP_SNOOZE_DAYS = 1;
/** Ab diesem Anteil belegt (von navigator.storage.estimate().quota) warnt die Bibliothek */
export const STORAGE_WARN = 0.8;

/** Maximale Länge des Undo-Stacks */
export const UNDO_MAX = 300;

/** Verzögerung fürs automatische Speichern (ms) */
export const SAVE_DELAY = 400;

/**
 * Blättern per Wischen: Die Seite wechselt erst, wenn man mindestens SWIPE_DIST der Breite
 * wischt – oder bei einem schnellen Wisch (≥ SWIPE_FLICK_V px/ms) über mindestens SWIPE_FLICK_MIN px.
 */
export const SWIPE_DIST = 0.35;
export const SWIPE_FLICK_V = 0.6;
export const SWIPE_FLICK_MIN = 90;

/**
 * Passt die Seite bei 100 % in der Höhe fast auf den Bildschirm (mindestens FIT_MIN der Breite,
 * die sie sonst hätte), wird sie so verkleinert, dass sie ganz sichtbar ist (z. B. im Hochformat).
 */
export const FIT_MIN = 0.75;

/** jsPDF 2.5.1 liegt im Repo (MIT-Lizenz), damit der PDF-Export auch offline geht */
export const JSPDF_URL = 'vendor/jspdf/jspdf.umd.min.js';
