// S145: Studio UI translations for all 9 card languages (it, es, pt, pt-BR, fr, de, nl, zh-Hans, pl) with English default.

export type StudioLang = "en" | "it" | "es" | "pt" | "pt-BR" | "fr" | "de" | "nl" | "zh-Hans" | "pl";
export type StudioLangPref = "auto" | StudioLang;

export const STUDIO_LANGS: readonly (readonly [StudioLangPref, string])[] = [
  ["auto", "Auto (Home Assistant)"],
  ["en", "English"],
  ["it", "Italiano"],
  ["es", "Español"],
  ["pt", "Português"],
  ["pt-BR", "Português (BR)"],
  ["fr", "Français"],
  ["de", "Deutsch"],
  ["nl", "Nederlands"],
  ["zh-Hans", "简体中文"],
  ["pl", "Polski"],
];

export const STUDIO_LANG_CODES: readonly Exclude<StudioLang, "en">[] = [
  "it", "es", "pt", "pt-BR", "fr", "de", "nl", "zh-Hans", "pl",
];

const STORAGE_KEY = "fp-studio-lang-v1";

export function readStudioLangPref(): StudioLangPref {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && STUDIO_LANGS.some(([code]) => code === v)) return v as StudioLangPref;
  } catch { /* ignore */ }
  return "auto";
}

export function writeStudioLangPref(pref: StudioLangPref): void {
  try {
    if (pref === "auto") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, pref);
  } catch { /* ignore */ }
}

/** Resolves a Home Assistant language tag (e.g. `it-IT`, `pt-BR`, `zh-CN`) to a supported Studio language. */
export function resolveStudioLang(pref: StudioLangPref, haLang?: string): StudioLang {
  if (pref !== "auto") return pref;
  const raw = (haLang ?? "").trim();
  if (!raw) return "en";
  const lower = raw.toLowerCase();
  if (lower === "pt-br") return "pt-BR";
  if (lower === "zh-hans" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh") return "zh-Hans";
  const base = lower.split("-")[0];
  if ((STUDIO_LANG_CODES as readonly string[]).includes(base)) return base as StudioLang;
  return "en";
}

export const STUDIO_KEYS = [
  "Plan locked", "Plan editable", "Light Designer",
  "Add", "Floors", "View", "Edit", "File", "Actions",
  "Openings", "Door", "Open doorway", "Window", "Slit window", "Opening", "Draw opening",
  "Wall", "Draw", "Areas", "Structure", "Zone", "Stairs",
  "Draw room", "Draw zone", "Draw water", "Draw outline", "Draw structure line",
  "Device…", "Street light", "Furniture", "Unlinked device",
  "Add floor", "Add roof floor", "Align to floor below…", "Align to floor above…",
  "Move up", "Move down", "Delete floor…",
  "Snap", "None", "Measure grid", "Lengths", "Ruler", "Graph overlay", "Labels", "Device names", "Names and values",
  "Floor below", "Floor above", "Preview night", "Theme", "Detail", "Heat map", "Camera thumbnail",
  "Saved views", "Save current view…", "Re-center", "Fit to window",
  "3D view", "3D preview", "Fullscreen", "Copy card view", "Language",
  "Home Assistant", "Check HA sync…", "Attention…", "Group", "All",
  "Link lights to switches", "North", "Rotate the plan", "Colours", "Trace image…",
  "Straighten walls (90°)", "Straighten walls (45°)", "Merge collinear walls",
  "Open…", "Import SVG…", "Import aerial / drone photo…", "Export…", "Export as…",
  "Include trace image", "Install code…", "Load demo", "Reset", "Save",
  "Help", "Undo", "Redo", "House", "+ New", "Rename", "Delete", "Cancel", "On", "Off",
] as const;

export type StudioKey = (typeof STUDIO_KEYS)[number];
type Dict = Record<StudioKey, string>;

const DICTS: Record<Exclude<StudioLang, "en">, Dict> = {
  it: {
    "Plan locked": "Pianta bloccata", "Plan editable": "Pianta modificabile", "Light Designer": "Designer Luci",
    "Add": "Aggiungi", "Floors": "Piani", "View": "Vista", "Edit": "Modifica", "File": "File", "Actions": "Azioni",
    "Openings": "Aperture", "Door": "Porta", "Open doorway": "Passaggio aperto", "Window": "Finestra", "Slit window": "Finestra a nastro", "Opening": "Apertura", "Draw opening": "Disegna apertura",
    "Wall": "Muro", "Draw": "Disegna", "Areas": "Aree", "Structure": "Struttura", "Zone": "Zona", "Stairs": "Scale",
    "Draw room": "Disegna stanza", "Draw zone": "Disegna zona", "Draw water": "Disegna acqua", "Draw outline": "Disegna contorno", "Draw structure line": "Disegna linea struttura",
    "Device…": "Dispositivo…", "Street light": "Lampione", "Furniture": "Mobili", "Unlinked device": "Dispositivo non collegato",
    "Add floor": "Aggiungi piano", "Add roof floor": "Aggiungi tetto", "Align to floor below…": "Allinea al piano sotto…", "Align to floor above…": "Allinea al piano sopra…",
    "Move up": "Sposta su", "Move down": "Sposta giù", "Delete floor…": "Elimina piano…",
    "Snap": "Aggancia", "None": "Nessuno", "Measure grid": "Griglia misure", "Lengths": "Lunghezze", "Ruler": "Righello", "Graph overlay": "Grafo casa", "Labels": "Etichette", "Device names": "Nomi dispositivi", "Names and values": "Nomi e valori",
    "Floor below": "Piano sotto", "Floor above": "Piano sopra", "Preview night": "Anteprima notte", "Theme": "Tema", "Detail": "Dettaglio", "Heat map": "Mappa termica", "Camera thumbnail": "Miniatura telecamera",
    "Saved views": "Viste salvate", "Save current view…": "Salva vista corrente…", "Re-center": "Ricentra", "Fit to window": "Adatta alla finestra",
    "3D view": "Vista 3D", "3D preview": "Anteprima 3D", "Fullscreen": "Schermo intero", "Copy card view": "Copia vista scheda", "Language": "Lingua",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Verifica sync HA…", "Attention…": "Attenzione…", "Group": "Gruppo", "All": "Tutti",
    "Link lights to switches": "Collega luci a interruttori", "North": "Nord", "Rotate the plan": "Ruota la pianta", "Colours": "Colori", "Trace image…": "Immagine di traccia…",
    "Straighten walls (90°)": "Raddrizza muri (90°)", "Straighten walls (45°)": "Raddrizza muri (45°)", "Merge collinear walls": "Unisci muri collineari",
    "Open…": "Apri…", "Import SVG…": "Importa SVG…", "Import aerial / drone photo…": "Importa foto aerea / drone…", "Export…": "Esporta…", "Export as…": "Esporta come…",
    "Include trace image": "Includi immagine di traccia", "Install code…": "Codice installazione…", "Load demo": "Carica demo", "Reset": "Reimposta", "Save": "Salva",
    "Help": "Aiuto", "Undo": "Annulla", "Redo": "Ripeti", "House": "Casa", "+ New": "+ Nuova", "Rename": "Rinomina", "Delete": "Elimina", "Cancel": "Annulla", "On": "On", "Off": "Off",
  },
  es: {
    "Plan locked": "Plano bloqueado", "Plan editable": "Plano editable", "Light Designer": "Diseñador de luces",
    "Add": "Añadir", "Floors": "Plantas", "View": "Ver", "Edit": "Editar", "File": "Archivo", "Actions": "Acciones",
    "Openings": "Aberturas", "Door": "Puerta", "Open doorway": "Paso abierto", "Window": "Ventana", "Slit window": "Ventana estrecha", "Opening": "Abertura", "Draw opening": "Dibujar abertura",
    "Wall": "Pared", "Draw": "Dibujar", "Areas": "Áreas", "Structure": "Estructura", "Zone": "Zona", "Stairs": "Escaleras",
    "Draw room": "Dibujar habitación", "Draw zone": "Dibujar zona", "Draw water": "Dibujar agua", "Draw outline": "Dibujar contorno", "Draw structure line": "Dibujar línea estructural",
    "Device…": "Dispositivo…", "Street light": "Farola", "Furniture": "Muebles", "Unlinked device": "Dispositivo sin vincular",
    "Add floor": "Añadir planta", "Add roof floor": "Añadir tejado", "Align to floor below…": "Alinear con planta inferior…", "Align to floor above…": "Alinear con planta superior…",
    "Move up": "Subir", "Move down": "Bajar", "Delete floor…": "Eliminar planta…",
    "Snap": "Ajuste", "None": "Ninguno", "Measure grid": "Cuadrícula de medida", "Lengths": "Longitudes", "Ruler": "Regla", "Graph overlay": "Grafo de casa", "Labels": "Etiquetas", "Device names": "Nombres de dispositivos", "Names and values": "Nombres y valores",
    "Floor below": "Planta inferior", "Floor above": "Planta superior", "Preview night": "Vista nocturna", "Theme": "Tema", "Detail": "Detalle", "Heat map": "Mapa de calor", "Camera thumbnail": "Miniatura de cámara",
    "Saved views": "Vistas guardadas", "Save current view…": "Guardar vista actual…", "Re-center": "Recentrar", "Fit to window": "Ajustar a ventana",
    "3D view": "Vista 3D", "3D preview": "Vista previa 3D", "Fullscreen": "Pantalla completa", "Copy card view": "Copiar vista de tarjeta", "Language": "Idioma",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Comprobar sync HA…", "Attention…": "Atención…", "Group": "Grupo", "All": "Todos",
    "Link lights to switches": "Vincular luces a interruptores", "North": "Norte", "Rotate the plan": "Rotar el plano", "Colours": "Colores", "Trace image…": "Imagen de calco…",
    "Straighten walls (90°)": "Enderezar paredes (90°)", "Straighten walls (45°)": "Enderezar paredes (45°)", "Merge collinear walls": "Unir paredes colineales",
    "Open…": "Abrir…", "Import SVG…": "Importar SVG…", "Import aerial / drone photo…": "Importar foto aérea / dron…", "Export…": "Exportar…", "Export as…": "Exportar como…",
    "Include trace image": "Incluir imagen de calco", "Install code…": "Código de instalación…", "Load demo": "Cargar demo", "Reset": "Restablecer", "Save": "Guardar",
    "Help": "Ayuda", "Undo": "Deshacer", "Redo": "Rehacer", "House": "Casa", "+ New": "+ Nueva", "Rename": "Renombrar", "Delete": "Eliminar", "Cancel": "Cancelar", "On": "Sí", "Off": "No",
  },
  pt: {
    "Plan locked": "Planta bloqueada", "Plan editable": "Planta editável", "Light Designer": "Designer de luzes",
    "Add": "Adicionar", "Floors": "Pisos", "View": "Ver", "Edit": "Editar", "File": "Ficheiro", "Actions": "Ações",
    "Openings": "Aberturas", "Door": "Porta", "Open doorway": "Passagem aberta", "Window": "Janela", "Slit window": "Janela estreita", "Opening": "Abertura", "Draw opening": "Desenhar abertura",
    "Wall": "Parede", "Draw": "Desenhar", "Areas": "Áreas", "Structure": "Estrutura", "Zone": "Zona", "Stairs": "Escadas",
    "Draw room": "Desenhar divisão", "Draw zone": "Desenhar zona", "Draw water": "Desenhar água", "Draw outline": "Desenhar contorno", "Draw structure line": "Desenhar linha estrutural",
    "Device…": "Dispositivo…", "Street light": "Poste de luz", "Furniture": "Mobiliário", "Unlinked device": "Dispositivo não ligado",
    "Add floor": "Adicionar piso", "Add roof floor": "Adicionar telhado", "Align to floor below…": "Alinhar ao piso inferior…", "Align to floor above…": "Alinhar ao piso superior…",
    "Move up": "Mover para cima", "Move down": "Mover para baixo", "Delete floor…": "Eliminar piso…",
    "Snap": "Ajustar", "None": "Nenhum", "Measure grid": "Grelha de medida", "Lengths": "Comprimentos", "Ruler": "Régua", "Graph overlay": "Grafo da casa", "Labels": "Etiquetas", "Device names": "Nomes dos dispositivos", "Names and values": "Nomes e valores",
    "Floor below": "Piso inferior", "Floor above": "Piso superior", "Preview night": "Pré-visualizar noite", "Theme": "Tema", "Detail": "Detalhe", "Heat map": "Mapa de calor", "Camera thumbnail": "Miniatura de câmara",
    "Saved views": "Vistas guardadas", "Save current view…": "Guardar vista atual…", "Re-center": "Recentrar", "Fit to window": "Ajustar à janela",
    "3D view": "Vista 3D", "3D preview": "Pré-visualização 3D", "Fullscreen": "Ecrã inteiro", "Copy card view": "Copiar vista do cartão", "Language": "Idioma",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Verificar sync HA…", "Attention…": "Atenção…", "Group": "Grupo", "All": "Todos",
    "Link lights to switches": "Ligar luzes a interruptores", "North": "Norte", "Rotate the plan": "Rodar a planta", "Colours": "Cores", "Trace image…": "Imagem de fundo…",
    "Straighten walls (90°)": "Alinhar paredes (90°)", "Straighten walls (45°)": "Alinhar paredes (45°)", "Merge collinear walls": "Unir paredes colineares",
    "Open…": "Abrir…", "Import SVG…": "Importar SVG…", "Import aerial / drone photo…": "Importar foto aérea / drone…", "Export…": "Exportar…", "Export as…": "Exportar como…",
    "Include trace image": "Incluir imagem de fundo", "Install code…": "Código de instalação…", "Load demo": "Carregar demo", "Reset": "Repor", "Save": "Guardar",
    "Help": "Ajuda", "Undo": "Desfazer", "Redo": "Refazer", "House": "Casa", "+ New": "+ Nova", "Rename": "Renomear", "Delete": "Eliminar", "Cancel": "Cancelar", "On": "Ligado", "Off": "Desligado",
  },
  "pt-BR": {
    "Plan locked": "Planta bloqueada", "Plan editable": "Planta editável", "Light Designer": "Designer de luzes",
    "Add": "Adicionar", "Floors": "Andares", "View": "Visualizar", "Edit": "Editar", "File": "Arquivo", "Actions": "Ações",
    "Openings": "Aberturas", "Door": "Porta", "Open doorway": "Passagem aberta", "Window": "Janela", "Slit window": "Janela estreita", "Opening": "Abertura", "Draw opening": "Desenhar abertura",
    "Wall": "Parede", "Draw": "Desenhar", "Areas": "Áreas", "Structure": "Estrutura", "Zone": "Zona", "Stairs": "Escadas",
    "Draw room": "Desenhar cômodo", "Draw zone": "Desenhar zona", "Draw water": "Desenhar água", "Draw outline": "Desenhar contorno", "Draw structure line": "Desenhar linha estrutural",
    "Device…": "Dispositivo…", "Street light": "Poste de luz", "Furniture": "Móveis", "Unlinked device": "Dispositivo não vinculado",
    "Add floor": "Adicionar andar", "Add roof floor": "Adicionar telhado", "Align to floor below…": "Alinhar ao andar inferior…", "Align to floor above…": "Alinhar ao andar superior…",
    "Move up": "Mover para cima", "Move down": "Mover para baixo", "Delete floor…": "Excluir andar…",
    "Snap": "Alinhar", "None": "Nenhum", "Measure grid": "Grade de medida", "Lengths": "Comprimentos", "Ruler": "Régua", "Graph overlay": "Grafo da casa", "Labels": "Rótulos", "Device names": "Nomes dos dispositivos", "Names and values": "Nomes e valores",
    "Floor below": "Andar inferior", "Floor above": "Andar superior", "Preview night": "Pré-visualizar noite", "Theme": "Tema", "Detail": "Detalhe", "Heat map": "Mapa de calor", "Camera thumbnail": "Miniatura da câmera",
    "Saved views": "Vistas salvas", "Save current view…": "Salvar vista atual…", "Re-center": "Recentralizar", "Fit to window": "Ajustar à janela",
    "3D view": "Vista 3D", "3D preview": "Prévia 3D", "Fullscreen": "Tela cheia", "Copy card view": "Copiar vista do card", "Language": "Idioma",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Verificar sync HA…", "Attention…": "Atenção…", "Group": "Grupo", "All": "Todos",
    "Link lights to switches": "Vincular luzes a interruptores", "North": "Norte", "Rotate the plan": "Girar a planta", "Colours": "Cores", "Trace image…": "Imagem de base…",
    "Straighten walls (90°)": "Endireitar paredes (90°)", "Straighten walls (45°)": "Endireitar paredes (45°)", "Merge collinear walls": "Mesclar paredes colineares",
    "Open…": "Abrir…", "Import SVG…": "Importar SVG…", "Import aerial / drone photo…": "Importar foto aérea / drone…", "Export…": "Exportar…", "Export as…": "Exportar como…",
    "Include trace image": "Incluir imagem de base", "Install code…": "Código de instalação…", "Load demo": "Carregar demo", "Reset": "Redefinir", "Save": "Salvar",
    "Help": "Ajuda", "Undo": "Desfazer", "Redo": "Refazer", "House": "Casa", "+ New": "+ Nova", "Rename": "Renomear", "Delete": "Excluir", "Cancel": "Cancelar", "On": "Ligado", "Off": "Desligado",
  },
  fr: {
    "Plan locked": "Plan verrouillé", "Plan editable": "Plan modifiable", "Light Designer": "Studio Lumières",
    "Add": "Ajouter", "Floors": "Étages", "View": "Affichage", "Edit": "Édition", "File": "Fichier", "Actions": "Actions",
    "Openings": "Ouvertures", "Door": "Porte", "Open doorway": "Passage ouvert", "Window": "Fenêtre", "Slit window": "Fenêtre bandeau", "Opening": "Ouverture", "Draw opening": "Dessiner ouverture",
    "Wall": "Mur", "Draw": "Dessiner", "Areas": "Zones", "Structure": "Structure", "Zone": "Zone", "Stairs": "Escaliers",
    "Draw room": "Dessiner pièce", "Draw zone": "Dessiner zone", "Draw water": "Dessiner eau", "Draw outline": "Dessiner contour", "Draw structure line": "Dessiner ligne structure",
    "Device…": "Appareil…", "Street light": "Lampadaire", "Furniture": "Meubles", "Unlinked device": "Appareil non lié",
    "Add floor": "Ajouter un étage", "Add roof floor": "Ajouter un toit", "Align to floor below…": "Aligner sur l'étage inférieur…", "Align to floor above…": "Aligner sur l'étage supérieur…",
    "Move up": "Monter", "Move down": "Descendre", "Delete floor…": "Supprimer l'étage…",
    "Snap": "Grille", "None": "Aucune", "Measure grid": "Grille de mesure", "Lengths": "Longueurs", "Ruler": "Règle", "Graph overlay": "Graphe maison", "Labels": "Étiquettes", "Device names": "Noms des appareils", "Names and values": "Noms et valeurs",
    "Floor below": "Étage inférieur", "Floor above": "Étage supérieur", "Preview night": "Aperçu nuit", "Theme": "Thème", "Detail": "Détail", "Heat map": "Carte thermique", "Camera thumbnail": "Miniature caméra",
    "Saved views": "Vues enregistrées", "Save current view…": "Enregistrer la vue…", "Re-center": "Recentrer", "Fit to window": "Ajuster à la fenêtre",
    "3D view": "Vue 3D", "3D preview": "Aperçu 3D", "Fullscreen": "Plein écran", "Copy card view": "Copier vue carte", "Language": "Langue",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Vérifier sync HA…", "Attention…": "Attention…", "Group": "Groupe", "All": "Tous",
    "Link lights to switches": "Lier lumières aux interrupteurs", "North": "Nord", "Rotate the plan": "Pivoter le plan", "Colours": "Couleurs", "Trace image…": "Image de calque…",
    "Straighten walls (90°)": "Redresser les murs (90°)", "Straighten walls (45°)": "Redresser les murs (45°)", "Merge collinear walls": "Fusionner murs colinéaires",
    "Open…": "Ouvrir…", "Import SVG…": "Importer SVG…", "Import aerial / drone photo…": "Importer photo aérienne / drone…", "Export…": "Exporter…", "Export as…": "Exporter en…",
    "Include trace image": "Inclure l'image de calque", "Install code…": "Code d'installation…", "Load demo": "Charger démo", "Reset": "Réinitialiser", "Save": "Enregistrer",
    "Help": "Aide", "Undo": "Annuler", "Redo": "Rétablir", "House": "Maison", "+ New": "+ Nouvelle", "Rename": "Renommer", "Delete": "Supprimer", "Cancel": "Annuler", "On": "Activé", "Off": "Désactivé",
  },
  de: {
    "Plan locked": "Plan gesperrt", "Plan editable": "Plan bearbeitbar", "Light Designer": "Licht-Designer",
    "Add": "Hinzufügen", "Floors": "Etagen", "View": "Ansicht", "Edit": "Bearbeiten", "File": "Datei", "Actions": "Aktionen",
    "Openings": "Öffnungen", "Door": "Tür", "Open doorway": "Offener Durchgang", "Window": "Fenster", "Slit window": "Schlitzfenster", "Opening": "Öffnung", "Draw opening": "Öffnung zeichnen",
    "Wall": "Wand", "Draw": "Zeichnen", "Areas": "Bereiche", "Structure": "Struktur", "Zone": "Zone", "Stairs": "Treppe",
    "Draw room": "Raum zeichnen", "Draw zone": "Zone zeichnen", "Draw water": "Wasser zeichnen", "Draw outline": "Umriss zeichnen", "Draw structure line": "Strukturlinie zeichnen",
    "Device…": "Gerät…", "Street light": "Straßenlaterne", "Furniture": "Möbel", "Unlinked device": "Unverknüpftes Gerät",
    "Add floor": "Etage hinzufügen", "Add roof floor": "Dach hinzufügen", "Align to floor below…": "An unterer Etage ausrichten…", "Align to floor above…": "An oberer Etage ausrichten…",
    "Move up": "Nach oben", "Move down": "Nach unten", "Delete floor…": "Etage löschen…",
    "Snap": "Raster", "None": "Aus", "Measure grid": "Maßraster", "Lengths": "Längen", "Ruler": "Lineal", "Graph overlay": "Haus-Graph", "Labels": "Beschriftungen", "Device names": "Gerätenamen", "Names and values": "Namen und Werte",
    "Floor below": "Etage darunter", "Floor above": "Etage darüber", "Preview night": "Nachtvorschau", "Theme": "Design", "Detail": "Detail", "Heat map": "Heatmap", "Camera thumbnail": "Kameravorschau",
    "Saved views": "Gespeicherte Ansichten", "Save current view…": "Aktuelle Ansicht speichern…", "Re-center": "Zentrieren", "Fit to window": "An Fenster anpassen",
    "3D view": "3D-Ansicht", "3D preview": "3D-Vorschau", "Fullscreen": "Vollbild", "Copy card view": "Kartenansicht kopieren", "Language": "Sprache",
    "Home Assistant": "Home Assistant", "Check HA sync…": "HA-Sync prüfen…", "Attention…": "Achtung…", "Group": "Gruppe", "All": "Alle",
    "Link lights to switches": "Lichter mit Schaltern verknüpfen", "North": "Norden", "Rotate the plan": "Plan drehen", "Colours": "Farben", "Trace image…": "Vorlagebild…",
    "Straighten walls (90°)": "Wände begradigen (90°)", "Straighten walls (45°)": "Wände begradigen (45°)", "Merge collinear walls": "Kollineare Wände verbinden",
    "Open…": "Öffnen…", "Import SVG…": "SVG importieren…", "Import aerial / drone photo…": "Luftbild / Drohnenfoto importieren…", "Export…": "Exportieren…", "Export as…": "Exportieren als…",
    "Include trace image": "Vorlagebild einschließen", "Install code…": "Installationscode…", "Load demo": "Demo laden", "Reset": "Zurücksetzen", "Save": "Speichern",
    "Help": "Hilfe", "Undo": "Rückgängig", "Redo": "Wiederholen", "House": "Haus", "+ New": "+ Neu", "Rename": "Umbenennen", "Delete": "Löschen", "Cancel": "Abbrechen", "On": "Ein", "Off": "Aus",
  },
  nl: {
    "Plan locked": "Plattegrond vergrendeld", "Plan editable": "Plattegrond bewerkbaar", "Light Designer": "Lichtontwerper",
    "Add": "Toevoegen", "Floors": "Verdiepingen", "View": "Weergave", "Edit": "Bewerken", "File": "Bestand", "Actions": "Acties",
    "Openings": "Openingen", "Door": "Deur", "Open doorway": "Open doorgang", "Window": "Raam", "Slit window": "Smal raam", "Opening": "Opening", "Draw opening": "Opening tekenen",
    "Wall": "Muur", "Draw": "Tekenen", "Areas": "Gebieden", "Structure": "Structuur", "Zone": "Zone", "Stairs": "Trap",
    "Draw room": "Kamer tekenen", "Draw zone": "Zone tekenen", "Draw water": "Water tekenen", "Draw outline": "Omtrek tekenen", "Draw structure line": "Structuurlijn tekenen",
    "Device…": "Apparaat…", "Street light": "Straatlantaarn", "Furniture": "Meubels", "Unlinked device": "Ongekoppeld apparaat",
    "Add floor": "Verdieping toevoegen", "Add roof floor": "Dak toevoegen", "Align to floor below…": "Uitlijnen op verdieping eronder…", "Align to floor above…": "Uitlijnen op verdieping erboven…",
    "Move up": "Omhoog", "Move down": "Omlaag", "Delete floor…": "Verdieping verwijderen…",
    "Snap": "Raster", "None": "Geen", "Measure grid": "Maatraster", "Lengths": "Lengtes", "Ruler": "Liniaal", "Graph overlay": "Huisgraaf", "Labels": "Labels", "Device names": "Apparaatnamen", "Names and values": "Namen en waarden",
    "Floor below": "Verdieping eronder", "Floor above": "Verdieping erboven", "Preview night": "Nachtvoorbeeld", "Theme": "Thema", "Detail": "Detail", "Heat map": "Warmtekaart", "Camera thumbnail": "Cameraminiatuur",
    "Saved views": "Opgeslagen weergaven", "Save current view…": "Huidige weergave opslaan…", "Re-center": "Centreren", "Fit to window": "Passend maken",
    "3D view": "3D-weergave", "3D preview": "3D-voorbeeld", "Fullscreen": "Volledig scherm", "Copy card view": "Kaartweergave kopiëren", "Language": "Taal",
    "Home Assistant": "Home Assistant", "Check HA sync…": "HA-sync controleren…", "Attention…": "Aandacht…", "Group": "Groep", "All": "Alle",
    "Link lights to switches": "Lampen aan schakelaars koppelen", "North": "Noorden", "Rotate the plan": "Plattegrond draaien", "Colours": "Kleuren", "Trace image…": "Overtrekafbeelding…",
    "Straighten walls (90°)": "Muren rechtzetten (90°)", "Straighten walls (45°)": "Muren rechtzetten (45°)", "Merge collinear walls": "Collineaire muren samenvoegen",
    "Open…": "Openen…", "Import SVG…": "SVG importeren…", "Import aerial / drone photo…": "Luchtfoto / dronefoto importeren…", "Export…": "Exporteren…", "Export as…": "Exporteren als…",
    "Include trace image": "Overtrekafbeelding opnemen", "Install code…": "Installatiecode…", "Load demo": "Demo laden", "Reset": "Resetten", "Save": "Opslaan",
    "Help": "Help", "Undo": "Ongedaan maken", "Redo": "Opnieuw", "House": "Huis", "+ New": "+ Nieuw", "Rename": "Hernoemen", "Delete": "Verwijderen", "Cancel": "Annuleren", "On": "Aan", "Off": "Uit",
  },
  "zh-Hans": {
    "Plan locked": "平面图已锁定", "Plan editable": "平面图可编辑", "Light Designer": "灯光设计器",
    "Add": "添加", "Floors": "楼层", "View": "视图", "Edit": "编辑", "File": "文件", "Actions": "操作",
    "Openings": "门窗开口", "Door": "门", "Open doorway": "开放门洞", "Window": "窗户", "Slit window": "条形窗", "Opening": "开口", "Draw opening": "绘制开口",
    "Wall": "墙体", "Draw": "绘制", "Areas": "区域", "Structure": "结构", "Zone": "分区", "Stairs": "楼梯",
    "Draw room": "绘制房间", "Draw zone": "绘制分区", "Draw water": "绘制水域", "Draw outline": "绘制外轮廓", "Draw structure line": "绘制结构线",
    "Device…": "设备…", "Street light": "路灯", "Furniture": "家具", "Unlinked device": "未绑定设备",
    "Add floor": "添加楼层", "Add roof floor": "添加屋顶层", "Align to floor below…": "与下层对齐…", "Align to floor above…": "与上层对齐…",
    "Move up": "上移", "Move down": "下移", "Delete floor…": "删除楼层…",
    "Snap": "吸附", "None": "无", "Measure grid": "测量网格", "Lengths": "尺寸标注", "Ruler": "标尺", "Graph overlay": "空间关系图", "Labels": "标签", "Device names": "设备名称", "Names and values": "名称和数值",
    "Floor below": "下层轮廓", "Floor above": "上层轮廓", "Preview night": "夜间预览", "Theme": "主题", "Detail": "细节", "Heat map": "热力图", "Camera thumbnail": "摄像头缩略图",
    "Saved views": "已保存视图", "Save current view…": "保存当前视图…", "Re-center": "重新居中", "Fit to window": "适应窗口",
    "3D view": "3D 视图", "3D preview": "3D 预览", "Fullscreen": "全屏", "Copy card view": "复制卡片视图", "Language": "语言",
    "Home Assistant": "Home Assistant", "Check HA sync…": "检查 HA 同步…", "Attention…": "注意…", "Group": "分组", "All": "全部",
    "Link lights to switches": "将灯光关联到开关", "North": "北", "Rotate the plan": "旋转平面图", "Colours": "颜色", "Trace image…": "底图描摹…",
    "Straighten walls (90°)": "拉直墙体 (90°)", "Straighten walls (45°)": "拉直墙体 (45°)", "Merge collinear walls": "合并共线墙体",
    "Open…": "打开…", "Import SVG…": "导入 SVG…", "Import aerial / drone photo…": "导入航拍/无人机照片…", "Export…": "导出…", "Export as…": "导出为…",
    "Include trace image": "包含底图", "Install code…": "安装代码…", "Load demo": "加载示例", "Reset": "重置", "Save": "保存",
    "Help": "帮助", "Undo": "撤销", "Redo": "重做", "House": "房屋", "+ New": "+ 新建", "Rename": "重命名", "Delete": "删除", "Cancel": "取消", "On": "开", "Off": "关",
  },
  pl: {
    "Plan locked": "Plan zablokowany", "Plan editable": "Plan edytowalny", "Light Designer": "Projektant świateł",
    "Add": "Dodaj", "Floors": "Piętra", "View": "Widok", "Edit": "Edycja", "File": "Plik", "Actions": "Akcje",
    "Openings": "Otwory", "Door": "Drzwi", "Open doorway": "Otwarte przejście", "Window": "Okno", "Slit window": "Okno pasmowe", "Opening": "Otwór", "Draw opening": "Rysuj otwór",
    "Wall": "Ściana", "Draw": "Rysuj", "Areas": "Obszary", "Structure": "Konstrukcja", "Zone": "Strefa", "Stairs": "Schody",
    "Draw room": "Rysuj pokój", "Draw zone": "Rysuj strefę", "Draw water": "Rysuj wodę", "Draw outline": "Rysuj obrys", "Draw structure line": "Rysuj linię konstrukcyjną",
    "Device…": "Urządzenie…", "Street light": "Latarnia", "Furniture": "Meble", "Unlinked device": "Niepowiązane urządzenie",
    "Add floor": "Dodaj piętro", "Add roof floor": "Dodaj dach", "Align to floor below…": "Wyrównaj do piętra poniżej…", "Align to floor above…": "Wyrównaj do piętra powyżej…",
    "Move up": "Przesuń w górę", "Move down": "Przesuń w dół", "Delete floor…": "Usuń piętro…",
    "Snap": "Przyciąganie", "None": "Brak", "Measure grid": "Siatka pomiarowa", "Lengths": "Długości", "Ruler": "Linijka", "Graph overlay": "Graf domu", "Labels": "Etykiety", "Device names": "Nazwy urządzeń", "Names and values": "Nazwy i wartości",
    "Floor below": "Piętro poniżej", "Floor above": "Piętro powyżej", "Preview night": "Podgląd nocy", "Theme": "Motyw", "Detail": "Szczegóły", "Heat map": "Mapa ciepła", "Camera thumbnail": "Miniatura kamery",
    "Saved views": "Zapisane widoki", "Save current view…": "Zapisz bieżący widok…", "Re-center": "Wyśrodkuj", "Fit to window": "Dopasuj do okna",
    "3D view": "Widok 3D", "3D preview": "Podgląd 3D", "Fullscreen": "Pełny ekran", "Copy card view": "Kopiuj widok karty", "Language": "Język",
    "Home Assistant": "Home Assistant", "Check HA sync…": "Sprawdź sync HA…", "Attention…": "Uwaga…", "Group": "Grupa", "All": "Wszystkie",
    "Link lights to switches": "Połącz światła z przełącznikami", "North": "Północ", "Rotate the plan": "Obróć plan", "Colours": "Kolory", "Trace image…": "Obraz podkładu…",
    "Straighten walls (90°)": "Wyprostuj ściany (90°)", "Straighten walls (45°)": "Wyprostuj ściany (45°)", "Merge collinear walls": "Połącz współliniowe ściany",
    "Open…": "Otwórz…", "Import SVG…": "Importuj SVG…", "Import aerial / drone photo…": "Importuj zdjęcie lotnicze / z drona…", "Export…": "Eksportuj…", "Export as…": "Eksportuj jako…",
    "Include trace image": "Dołącz obraz podkładu", "Install code…": "Kod instalacji…", "Load demo": "Wczytaj demo", "Reset": "Resetuj", "Save": "Zapisz",
    "Help": "Pomoc", "Undo": "Cofnij", "Redo": "Ponów", "House": "Dom", "+ New": "+ Nowy", "Rename": "Zmień nazwę", "Delete": "Usuń", "Cancel": "Anuluj", "On": "Wł.", "Off": "Wył.",
  },
};

/** Translates a Studio UI key into `lang`, falling back to the English key. */
export function te(lang: StudioLang, key: StudioKey): string {
  if (lang === "en") return key;
  return DICTS[lang]?.[key] ?? key;
}

export function studioDict(lang: Exclude<StudioLang, "en">): Dict {
  return DICTS[lang];
}
