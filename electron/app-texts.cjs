// The texts the desktop shell shows itself: the menu bar and its dialogs, in the languages of the app.
// The window reports its language (`nex-note:update-menu-state`); the last one is kept in the profile,
// so that the menu bar speaks it from the first moment of the next start. The dialogs of the Developer
// App about its own rebuild stay in English.

const fs = require('node:fs');
const path = require('node:path');

const LANGUAGE_FILE = 'interface-language.json';
const FALLBACK_LANGUAGE = 'en';

const TEXTS = {
  en: {
    file: 'File', new: 'New Score', open: 'Open…', save: 'Save', saveAs: 'Save As…', saveProject: 'Save Project (.nxn)',
    projectFolder: 'Project Folder…', exportMxl: 'Export MusicXML / .mxl', exportAbc: 'Export ABC',
    exportParts: 'Export All Parts (ZIP)', printAllParts: 'Export All Parts as PDF…', pageSetup: 'Page Setup…',
    exportPdf: 'Export PDF…', exportPracticePack: 'Export Practice Pack', closeScore: 'Close Score', closeWindow: 'Close Window',
    quit: 'Quit', quitApp: 'Quit {app}',
    edit: 'Edit', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', duplicate: 'Duplicate Selection',
    deleteNote: 'Delete Selected Note', selectAll: 'Select All', instruments: 'Instruments…', find: 'Find / Go To',
    view: 'View', navigator: 'Toggle Navigator', inspector: 'Toggle Inspector', assistant: 'Toggle Assistant',
    zoomIn: 'Zoom In', zoomOut: 'Zoom Out', resetZoom: 'Reset Zoom', page: 'Page View',
    continuousVertical: 'Continuous Vertical View', continuousHorizontal: 'Continuous Horizontal View',
    editView: 'Edit View', printView: 'Print View', stageView: 'Stage View', notationFont: 'Notation Font', bravura: 'Bravura (default)',
    petaluma: 'Petaluma (handwritten)', reload: 'Reload', forceReload: 'Force Reload', devTools: 'Toggle Developer Tools',
    fullScreen: 'Toggle Full Screen',
    window: 'Window', minimize: 'Minimize', zoom: 'Zoom', close: 'Close', front: 'Bring All to Front',
    help: 'Help', searchCommands: 'Search Commands', askClaude: 'Ask Claude…', about: 'About {app}', services: 'Services', hide: 'Hide {app}',
    hideOthers: 'Hide Others', showAll: 'Show All',
    projectFiles: 'Nex Note projects', imageFiles: 'Images and PDFs', importFiles: 'MIDI and notation imports', packedFiles: 'Compressed MusicXML',
    openTitle: 'Open Score', musicFiles: 'Music scores', allFiles: 'All files', saveAsTitle: 'Save As', syncFolderTitle: 'Folder for All Devices', syncFolderChoose: 'Use This Folder', exportPdfTitle: 'Export PDF',
    fontSaved: 'Notation font saved',
    fontSavedDetail: 'Restart Nex Note to apply the new notation font. Unsaved scores are not affected until then.',
    busy: 'Nex Note is still working', busyDetail: 'Your last changes may not be stored yet.', wait: 'Wait', closeAnyway: 'Close Anyway',
    portTaken: '{app} cannot start yet',
    portTakenDetail: 'Another program uses port {port} on this computer. {app} needs it to open your library. Quit that program, or wait a moment, and try again. Your scores are not affected.',
    tryAgain: 'Try Again',
  },
  de: {
    file: 'Datei', new: 'Neue Partitur', open: 'Öffnen…', save: 'Speichern', saveAs: 'Speichern unter…', saveProject: 'Projekt speichern (.nxn)',
    projectFolder: 'Projektordner…', exportMxl: 'MusicXML / .mxl exportieren', exportAbc: 'ABC exportieren',
    exportParts: 'Alle Stimmen exportieren (ZIP)', printAllParts: 'Alle Stimmen als PDF exportieren…', pageSetup: 'Seite einrichten…',
    exportPdf: 'PDF exportieren…', exportPracticePack: 'Übungspaket exportieren', closeScore: 'Partitur schließen', closeWindow: 'Fenster schließen',
    quit: 'Beenden', quitApp: '{app} beenden',
    edit: 'Bearbeiten', undo: 'Rückgängig', redo: 'Wiederholen', cut: 'Ausschneiden', copy: 'Kopieren', paste: 'Einfügen', duplicate: 'Auswahl duplizieren',
    deleteNote: 'Ausgewählte Note löschen', selectAll: 'Alles auswählen', instruments: 'Instrumente…', find: 'Suchen / Gehe zu',
    view: 'Ansicht', navigator: 'Navigator ein-/ausblenden', inspector: 'Inspektor ein-/ausblenden', assistant: 'Assistent ein-/ausblenden',
    zoomIn: 'Vergrößern', zoomOut: 'Verkleinern', resetZoom: 'Originalgröße', page: 'Seitenansicht',
    continuousVertical: 'Vertikale Endlosansicht', continuousHorizontal: 'Horizontale Endlosansicht',
    editView: 'Bearbeitungsansicht', printView: 'Druckansicht', stageView: 'Auftrittsmodus', notationFont: 'Notenschrift', bravura: 'Bravura (Standard)',
    petaluma: 'Petaluma (handschriftlich)', reload: 'Neu laden', forceReload: 'Neu laden ohne Cache', devTools: 'Entwicklerwerkzeuge ein-/ausblenden',
    fullScreen: 'Vollbild ein/aus',
    window: 'Fenster', minimize: 'Minimieren', zoom: 'Zoomen', close: 'Schließen', front: 'Alle nach vorne bringen',
    help: 'Hilfe', searchCommands: 'Befehle suchen', askClaude: 'Claude fragen…', about: 'Über {app}', services: 'Dienste', hide: '{app} ausblenden',
    hideOthers: 'Andere ausblenden', showAll: 'Alle einblenden',
    projectFiles: 'Nex-Note-Projekte', imageFiles: 'Bilder und PDFs', importFiles: 'MIDI und andere Notenformate', packedFiles: 'Komprimiertes MusicXML',
    openTitle: 'Partitur öffnen', musicFiles: 'Partituren', allFiles: 'Alle Dateien', saveAsTitle: 'Speichern unter', syncFolderTitle: 'Ordner für alle Geräte', syncFolderChoose: 'Diesen Ordner verwenden', exportPdfTitle: 'PDF exportieren',
    fontSaved: 'Notenschrift gespeichert',
    fontSavedDetail: 'Starte Nex Note neu, um die neue Notenschrift zu verwenden. Bis dahin ändert sich an ungesicherten Partituren nichts.',
    busy: 'Nex Note arbeitet noch', busyDetail: 'Deine letzten Änderungen sind vielleicht noch nicht gespeichert.', wait: 'Warten', closeAnyway: 'Trotzdem schließen',
    portTaken: '{app} kann noch nicht starten',
    portTakenDetail: 'Ein anderes Programm verwendet den Port {port} auf diesem Computer. {app} braucht ihn, um deine Bibliothek zu öffnen. Beende das Programm oder warte einen Moment und versuche es erneut. Deine Partituren sind nicht betroffen.',
    tryAgain: 'Erneut versuchen',
  },
  fr: {
    file: 'Fichier', new: 'Nouvelle partition', open: 'Ouvrir…', save: 'Enregistrer', saveAs: 'Enregistrer sous…', saveProject: 'Enregistrer le projet (.nxn)',
    projectFolder: 'Dossier de projets…', exportMxl: 'Exporter en MusicXML / .mxl', exportAbc: 'Exporter en ABC',
    exportParts: 'Exporter toutes les parties (ZIP)', printAllParts: 'Exporter toutes les parties en PDF…', pageSetup: 'Mise en page…',
    exportPdf: 'Exporter en PDF…', exportPracticePack: 'Exporter le pack de travail', closeScore: 'Fermer la partition', closeWindow: 'Fermer la fenêtre',
    quit: 'Quitter', quitApp: 'Quitter {app}',
    edit: 'Édition', undo: 'Annuler', redo: 'Rétablir', cut: 'Couper', copy: 'Copier', paste: 'Coller', duplicate: 'Dupliquer la sélection',
    deleteNote: 'Supprimer la note sélectionnée', selectAll: 'Tout sélectionner', instruments: 'Instruments…', find: 'Rechercher / Aller à',
    view: 'Vue', navigator: 'Afficher/masquer le navigateur', inspector: 'Afficher/masquer l’inspecteur', assistant: 'Afficher/masquer l’assistant',
    zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière', resetZoom: 'Taille réelle', page: 'Vue page',
    continuousVertical: 'Vue continue verticale', continuousHorizontal: 'Vue continue horizontale',
    editView: 'Vue d’édition', printView: 'Vue d’impression', stageView: 'Mode scène', notationFont: 'Police de notation', bravura: 'Bravura (par défaut)',
    petaluma: 'Petaluma (manuscrite)', reload: 'Recharger', forceReload: 'Recharger sans le cache', devTools: 'Afficher/masquer les outils de développement',
    fullScreen: 'Activer/désactiver le plein écran',
    window: 'Fenêtre', minimize: 'Réduire', zoom: 'Réduire/agrandir', close: 'Fermer', front: 'Tout ramener au premier plan',
    help: 'Aide', searchCommands: 'Rechercher des commandes', askClaude: 'Demander à Claude…', about: 'À propos de {app}', services: 'Services', hide: 'Masquer {app}',
    hideOthers: 'Masquer les autres', showAll: 'Tout afficher',
    projectFiles: 'Projets Nex Note', imageFiles: 'Images et PDF', importFiles: 'MIDI et autres formats de partition', packedFiles: 'MusicXML compressé',
    openTitle: 'Ouvrir une partition', musicFiles: 'Partitions', allFiles: 'Tous les fichiers', saveAsTitle: 'Enregistrer sous', syncFolderTitle: 'Dossier pour tous les appareils', syncFolderChoose: 'Utiliser ce dossier', exportPdfTitle: 'Exporter en PDF',
    fontSaved: 'Police de notation enregistrée',
    fontSavedDetail: 'Redémarrez Nex Note pour utiliser la nouvelle police de notation. D’ici là, rien ne change dans les partitions non enregistrées.',
    busy: 'Nex Note travaille encore', busyDetail: 'Vos dernières modifications ne sont peut-être pas encore enregistrées.', wait: 'Attendre', closeAnyway: 'Fermer quand même',
    portTaken: '{app} ne peut pas encore démarrer',
    portTakenDetail: 'Un autre programme utilise le port {port} de cet ordinateur. {app} en a besoin pour ouvrir votre bibliothèque. Quittez ce programme ou patientez un instant, puis réessayez. Vos partitions ne sont pas touchées.',
    tryAgain: 'Réessayer',
  },
  es: {
    file: 'Archivo', new: 'Partitura nueva', open: 'Abrir…', save: 'Guardar', saveAs: 'Guardar como…', saveProject: 'Guardar el proyecto (.nxn)',
    projectFolder: 'Carpeta de proyectos…', exportMxl: 'Exportar MusicXML / .mxl', exportAbc: 'Exportar ABC',
    exportParts: 'Exportar todas las partes (ZIP)', printAllParts: 'Exportar todas las partes como PDF…', pageSetup: 'Configurar página…',
    exportPdf: 'Exportar PDF…', exportPracticePack: 'Exportar el paquete de estudio', closeScore: 'Cerrar partitura', closeWindow: 'Cerrar ventana',
    quit: 'Salir', quitApp: 'Salir de {app}',
    edit: 'Editar', undo: 'Deshacer', redo: 'Rehacer', cut: 'Cortar', copy: 'Copiar', paste: 'Pegar', duplicate: 'Duplicar la selección',
    deleteNote: 'Eliminar la nota seleccionada', selectAll: 'Seleccionar todo', instruments: 'Instrumentos…', find: 'Buscar / Ir a',
    view: 'Vista', navigator: 'Mostrar u ocultar el navegador', inspector: 'Mostrar u ocultar el inspector', assistant: 'Mostrar u ocultar el asistente',
    zoomIn: 'Acercar', zoomOut: 'Alejar', resetZoom: 'Tamaño real', page: 'Vista de página',
    continuousVertical: 'Vista continua vertical', continuousHorizontal: 'Vista continua horizontal',
    editView: 'Vista de edición', printView: 'Vista de impresión', stageView: 'Modo escenario', notationFont: 'Fuente musical', bravura: 'Bravura (predeterminada)',
    petaluma: 'Petaluma (manuscrita)', reload: 'Recargar', forceReload: 'Recargar sin caché', devTools: 'Mostrar u ocultar las herramientas de desarrollo',
    fullScreen: 'Activar o desactivar pantalla completa',
    window: 'Ventana', minimize: 'Minimizar', zoom: 'Ampliar/reducir', close: 'Cerrar', front: 'Traer todo al frente',
    help: 'Ayuda', searchCommands: 'Buscar comandos', askClaude: 'Preguntar a Claude…', about: 'Acerca de {app}', services: 'Servicios', hide: 'Ocultar {app}',
    hideOthers: 'Ocultar otros', showAll: 'Mostrar todo',
    projectFiles: 'Proyectos de Nex Note', imageFiles: 'Imágenes y PDF', importFiles: 'MIDI y otros formatos de partitura', packedFiles: 'MusicXML comprimido',
    openTitle: 'Abrir partitura', musicFiles: 'Partituras', allFiles: 'Todos los archivos', saveAsTitle: 'Guardar como', syncFolderTitle: 'Carpeta para todos los dispositivos', syncFolderChoose: 'Usar esta carpeta', exportPdfTitle: 'Exportar PDF',
    fontSaved: 'Fuente musical guardada',
    fontSavedDetail: 'Reinicia Nex Note para usar la nueva fuente musical. Hasta entonces no cambia nada en las partituras sin guardar.',
    busy: 'Nex Note sigue trabajando', busyDetail: 'Puede que tus últimos cambios aún no estén guardados.', wait: 'Esperar', closeAnyway: 'Cerrar de todos modos',
    portTaken: '{app} todavía no puede iniciarse',
    portTakenDetail: 'Otro programa usa el puerto {port} en este ordenador. {app} lo necesita para abrir tu biblioteca. Cierra ese programa o espera un momento e inténtalo de nuevo. Tus partituras no se ven afectadas.',
    tryAgain: 'Reintentar',
  },
  zh: {
    file: '文件', new: '新建乐谱', open: '打开…', save: '保存', saveAs: '另存为…', saveProject: '保存项目 (.nxn)',
    projectFolder: '项目文件夹…', exportMxl: '导出 MusicXML / .mxl', exportAbc: '导出 ABC',
    exportParts: '导出所有分谱 (ZIP)', printAllParts: '将所有分谱导出为 PDF…', pageSetup: '页面设置…',
    exportPdf: '导出 PDF…', exportPracticePack: '导出练习包', closeScore: '关闭乐谱', closeWindow: '关闭窗口',
    quit: '退出', quitApp: '退出 {app}',
    edit: '编辑', undo: '撤销', redo: '重做', cut: '剪切', copy: '复制', paste: '粘贴', duplicate: '复制并粘贴所选',
    deleteNote: '删除所选音符', selectAll: '全选', instruments: '乐器…', find: '查找 / 跳转',
    view: '视图', navigator: '显示/隐藏导航器', inspector: '显示/隐藏检查器', assistant: '显示/隐藏助手',
    zoomIn: '放大', zoomOut: '缩小', resetZoom: '实际大小', page: '分页视图',
    continuousVertical: '纵向连续视图', continuousHorizontal: '横向连续视图',
    editView: '编辑视图', printView: '打印视图', stageView: '演出模式', notationFont: '乐谱字体', bravura: 'Bravura（默认）',
    petaluma: 'Petaluma（手写）', reload: '重新加载', forceReload: '强制重新加载', devTools: '显示/隐藏开发者工具',
    fullScreen: '切换全屏',
    window: '窗口', minimize: '最小化', zoom: '缩放', close: '关闭', front: '全部置于顶层',
    help: '帮助', searchCommands: '搜索命令', askClaude: '询问 Claude…', about: '关于 {app}', services: '服务', hide: '隐藏 {app}',
    hideOthers: '隐藏其他', showAll: '全部显示',
    projectFiles: 'Nex Note 项目', imageFiles: '图片和 PDF', importFiles: 'MIDI 和其他乐谱格式', packedFiles: '压缩的 MusicXML',
    openTitle: '打开乐谱', musicFiles: '乐谱', allFiles: '所有文件', saveAsTitle: '另存为', syncFolderTitle: '所有设备共用的文件夹', syncFolderChoose: '使用此文件夹', exportPdfTitle: '导出 PDF',
    fontSaved: '乐谱字体已保存',
    fontSavedDetail: '重新启动 Nex Note 后即可使用新的乐谱字体。在此之前，未保存的乐谱不受影响。',
    busy: 'Nex Note 仍在工作', busyDetail: '您最近的更改可能尚未保存。', wait: '等待', closeAnyway: '仍然关闭',
    portTaken: '{app} 暂时无法启动',
    portTakenDetail: '另一个程序正在使用此电脑的端口 {port}。{app} 需要该端口才能打开您的资料库。请退出该程序或稍候重试。您的乐谱不受影响。',
    tryAgain: '重试',
  },
};

function normalizeLanguage(value) {
  const language = String(value || '').toLowerCase().split(/[-_]/)[0];
  return Object.hasOwn(TEXTS, language) ? language : null;
}

function textFor(language, key, values = {}) {
  const text = TEXTS[normalizeLanguage(language) ?? FALLBACK_LANGUAGE][key];
  if (text === undefined) throw new Error(`No text "${key}" for the desktop shell`);
  return text.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(values, name) ? String(values[name]) : match));
}

/** The language of the window, remembered in the profile folder. */
function createAppTexts({ userDataPath, fileSystem = fs }) {
  const file = path.join(userDataPath, LANGUAGE_FILE);
  let language = null;
  let written = Promise.resolve();
  try {
    language = normalizeLanguage(JSON.parse(fileSystem.readFileSync(file, 'utf8'))?.language);
  } catch {
    // First start, or a file that cannot be read: English, until the window reports its language.
  }

  return {
    language: () => language ?? FALLBACK_LANGUAGE,
    text: (key, values) => textFor(language, key, values),
    setLanguage(value) {
      const next = normalizeLanguage(value);
      if (!next || next === language) return;
      language = next;
      // One after the other: a window reports English for a moment before it has read its own language.
      written = written
        .then(() => fileSystem.promises.mkdir(userDataPath, { recursive: true }))
        .then(() => fileSystem.promises.writeFile(file, `${JSON.stringify({ language })}\n`))
        .catch((error) => console.error('Could not remember the language of the menus:', error?.code || 'unknown'));
    },
  };
}

module.exports = { TEXTS, createAppTexts, normalizeLanguage, textFor };
