/**
 * What an action is called in other notation programs and languages. The Command Center searches these words
 * besides the titles, so that "Smart Shape", "Lignes" or "Taktart" finds the action under every language.
 * Keys are ids of actions; one that ends in * stands for all ids that begin so.
 */
const SYNONYMS: Record<string, string> = {
  // Files, page and parts
  'new-score': 'setup wizard quick start neue partitur nouvelle partition nueva partitura 新建乐谱',
  'export-mxl': 'musicxml compressed austausch',
  'page-setup': 'document setup page settings page layout tool page size seite einrichten papier format mise en page configurar página 页面设置',
  'print-all-parts': 'parts dynamic parts linked parts stimmen drucken parties partes 分谱',
  'view-part-*': 'dynamic parts linked parts edit part stimme partie particella parte 分谱',
  instruments: 'add or remove instruments score manager staff tool staves instrumente notensysteme instruments instrumentos 乐器',
  'concert-pitch': 'transposing score display in concert pitch sounding pitch klingend transponierende partitur sons réels ut afinación real 实音',
  'layout-cleanup': 'reset layout magnetic layout optimize',
  'view-continuous-horizontal': 'panorama scroll view galley fortlaufend endlos',
  'view-continuous-vertical': 'scroll view studio view',
  'view-page': 'page view print view seitenansicht vue page 页面视图',
  'toggle-palette': 'gallery galleries palettes tool palette werkzeuge paletten palettes paletas 面板',
  'toggle-inspector': 'properties inspector eigenschaften propriétés propiedades 属性',
  'focus-find': 'go to bar go to measure gehe zu takt navigate aller à la mesure ir al compás 转到小节',
  // Playback
  'playback-toggle': 'transport playback wiedergabe abspielen lecture reproducir 播放',
  'midi-output': 'midi out play devices virtual instruments midi ausgang ausgabe gerät sortie midi salida midi 输出',
  'expression-maps': 'articulation map articulation set sound variations playback template expression map artikulation mapa de articulación 奏法映射',
  'toggle-metronome': 'click klick metronom métronome claqueta 节拍器',
  // Entry
  'toggle-note-input': 'step time step input simple entry keypad alphabetic input noteneingabe saisie entrada de notas 音符输入',
  'toggle-handwriting': 'handwriting pencil pen draw stylus handschrift stift schreiben zeichnen manuscrit crayon stylet manuscrito lápiz escribir a mano 手写 铅笔',
  'toggle-chord-input': 'chord mode akkord',
  'insert-rest': 'pause silence silencio 休止符',
  'set-active-voice-*': 'layer ebene stimme voix voz 声部',
  'toggle-tie': 'haltebogen liaison de prolongation ligadura de prolongación 延音线',
  'toggle-slur': 'phrase mark legato slur smart shape bindebogen legatobogen liaison ligadura de expresión 连音线',
  'transpose-*': 'interval utilities move notes transponieren verschieben transposer transportar 移调',
  'articulation-*': 'articulation tool keypad articulations artikulation artikulationszeichen articulation articulación 奏法',
  'note-mark-*': 'symbols articulation tool ornament verzierung ornement adorno 装饰音 tremolo arpeggio trill triller',
  'beam-*': 'beam over barlines balken ligature barra 符杠',
  // Text and signs
  'inline-entry-dynamic': 'expression text expressions expression tool dynamik lautstärke nuances dinámica 力度',
  'dynamic-*': 'expression text expression tool dynamik lautstärke nuances dinámica 力度',
  'hairpin-*': 'lines smart shape hairpins gabel crescendo decrescendo soufflet regulador 渐强 渐弱',
  'inline-entry-tempo': 'tempo text metronome mark tempo marking expression tool tempoangabe indication de tempo indicación de tempo 速度',
  'inline-entry-key': 'key signature tool tonart vorzeichnung armure tonalité armadura 调号',
  'open-inspector-key': 'key signature tool tonart vorzeichnung armure tonalité armadura 调号',
  'inline-entry-time': 'time signature tool meter taktart mesure chiffrage compás 拍号',
  'inline-entry-clef': 'clef tool schlüssel clé clef clave 谱号',
  'open-inspector-time-clef': 'time signature tool clef tool taktart schlüssel mesure clé compás clave 拍号 谱号',
  'inline-entry-repeat': 'repeat tool measure tool barlines volta endings wiederholung klammer coda segno reprise repetición 反复',
  'inline-entry-lyrics': 'lyrics tool liedtext gesangstext strophe paroles letra 歌词',
  'focus-lyric-line': 'lyrics tool liedtext gesangstext paroles letra 歌词',
  'inline-entry-staffText': 'technique text expression text spieltechnik vortragsbezeichnung texte de portée texto de pentagrama 谱表文本',
  'focus-staff-text': 'technique text expression text spieltechnik vortragsbezeichnung texte de portée texto de pentagrama 谱表文本',
  'inline-entry-systemText': 'system text systemtext texte de système texto de sistema 系统文本',
  'inline-entry-expression': 'expression text technique text vortragsbezeichnung ausdruck expression expresión 表情',
  'inline-entry-line': 'lines smart shape linien pedal ottava 8va glissando pedallinie lignes líneas 线条',
  'inline-entry-rehearsal': 'rehearsal marks studierzeichen übungszeichen lettre de répétition marca de ensayo 排练号',
  'focus-rehearsal-mark': 'rehearsal marks studierzeichen übungszeichen lettre de répétition marca de ensayo 排练号',
  'focus-chord-symbol': 'chord tool chord symbols akkordsymbol akkordbezeichnung symbole d accord cifrado 和弦符号',
  // Bars
  'barline-*': 'barline tool measure tool taktstrich barre de mesure barra de compás 小节线',
  'structure-add-*': 'repeat tool repeat barlines wiederholung reprise repetición 反复',
  'structure-set-ending-*': 'volta repeat tool endings lines klammer haus casilla 跳房子',
  'structure-insert-measure*': 'add bar create bar measure tool takt einfügen insérer une mesure insertar compás 插入小节',
  'structure-delete-measure*': 'delete bar takt löschen supprimer la mesure eliminar compás 删除小节',
  'open-inspector-repeats-endings': 'repeat tool volta ending lines wiederholung klammer reprise volta casilla 反复 跳房子',
  'structure-system-break': 'line break zeilenumbruch systemumbruch saut de système salto de sistema 换行',
  'structure-page-break': 'seitenumbruch saut de page salto de página 换页',
  'open-inspector-parts': 'staff attributes instrument change transposition',
};

const exact = new Map(Object.entries(SYNONYMS).filter(([id]) => !id.endsWith('*')));
const families = Object.entries(SYNONYMS).filter(([id]) => id.endsWith('*')).map(([id, words]) => [id.slice(0, -1), words] as const);

export function commandSynonyms(id: string) {
  return [exact.get(id), ...families.filter(([start]) => id.startsWith(start)).map(([, words]) => words)].filter(Boolean).join(' ');
}

export const SYNONYM_IDS = Object.keys(SYNONYMS);

/** Letters without accents, so that "armure clé" and "armure cle" find the same. */
export const plainLetters = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
