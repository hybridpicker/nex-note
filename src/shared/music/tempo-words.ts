/** Words that change the tempo or bring it back. */
export const TEMPO_CHANGE = /^(rit|ritard|ritardando|riten|ritenuto|rall|rallentando|accel|accelerando|string|stringendo|allarg|allargando|stretto|calando|a tempo|tempo i|tempo primo)\b/i;

/** Words that name a tempo of their own: the engraver sets them in bold, as MuseScore does. */
export const TEMPO_NAME = /^(larg|lent|langsam|breit|grave|schwer|adag|ruhig|andant|gehend|moder|m[aä](ß|ss)ig|allegr|animato|maestoso|viva|vivo|vite|rasch|schnell|lebhaft|lebendig|prest|geschwind|rubato|doppio|sehr|etwas|ziemlich)/i;
