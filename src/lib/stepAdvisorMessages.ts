import type { StepClassifiedFeature } from './stepFeatureClassification';
import type { ProposalReview } from './stepProposalReview';

type Geometry = StepClassifiedFeature['geometryKind'];
type Evidence = StepClassifiedFeature['evidence'][number];
type Interpretation = StepClassifiedFeature['manufacturingInterpretations'][number];
type Unknown = StepClassifiedFeature['unknowns'][number];
type Statement =
  | ['evidence', Evidence]
  | ['interpretation', Interpretation]
  | ['unknown', Unknown]
  | ['limitation', string];

type GeometryOf<K extends Geometry> = Extract<StepClassifiedFeature, {geometryKind: K}>['geometry'];
type Context = GeometryOf<'contour-wire'>['topology'] | GeometryOf<'unresolved-boundary'>['resolution'] | 'islands';
type GeometryText = readonly [
  kind: Evidence['kind'] | Interpretation['kind'] | Unknown['kind'] | 'limitation',
  original: string, german: string, context?: Context
];

// G1 evidence and limitations are free text. Check the original even for typed G2
// statements so a new qualification or negation can never inherit a stale label.
const geometryTexts: Record<Geometry, readonly GeometryText[]> = {
  'hole': [
    ['verified-geometry', 'Exact cylindrical BRep face with exactly two matching closed circular boundaries.', 'Exakte zylindrische BRep-Fläche mit genau zwei übereinstimmenden geschlossenen Kreisbegrenzungen.'],
    ['limitation', 'Blind/through termination is unresolved.', 'Es ist nicht geklärt, ob eine Sackbohrung oder eine Durchgangsbohrung vorliegt.'],
    ['limitation', 'Recognition does not prove accessibility, collision freedom or machining approval.', 'Die Erkennung belegt weder Zugänglichkeit noch Kollisionsfreiheit noch eine Bearbeitungsfreigabe.'],
    ['hole-making', 'The recognized cylindrical hole geometry may be interpreted for a user-selected hole-making process; no process is selected here.', 'Die erkannte zylindrische Bohrungsgeometrie kann für ein vom Benutzer gewähltes Bohrungsverfahren interpretiert werden. Hier ist kein Verfahren ausgewählt.'],
    ['recognition-specific', 'Exactly two matching closed circular boundaries support conservative hole recognition.', 'Genau zwei übereinstimmende geschlossene Kreisbegrenzungen stützen die konservative Bohrungserkennung.'],
    ['feature-termination', 'Blind versus through termination is unresolved.', 'Es ist nicht geklärt, ob eine Sackbohrung oder eine Durchgangsbohrung vorliegt.'],
    ['setup-accessibility', 'Tool approach and reach are not established by geometry recognition.', 'Werkzeuganfahrt und Werkzeugreichweite sind durch die Geometrieerkennung nicht nachgewiesen.'],
    ['collision-clearance', 'Tool and holder collision freedom are not established.', 'Die Kollisionsfreiheit von Werkzeug und Halter ist nicht nachgewiesen.'],
    ['explicit-user-selection', 'Production use requires explicit hole feature selection.', 'Für die Fertigung muss das Bohrungsmerkmal ausdrücklich ausgewählt werden.'],
  ],
  'unclassified-cylinder': [
    ['verified-geometry', 'Native BRep surface is cylindrical.', 'Die native BRep-Oberfläche ist zylindrisch.'],
    ['limitation', 'Conservative hole recognition requirements were not met.', 'Die Anforderungen der konservativen Bohrungserkennung wurden nicht erfüllt.'],
    ['limitation', 'No manufacturing intent is inferred.', 'Es wird keine Fertigungsabsicht abgeleitet.'],
    ['geometry-support', 'The conservative recognized-hole boundary contract was not satisfied.', 'Die Begrenzung erfüllt die konservativen Kriterien für eine erkannte Bohrung nicht.'],
    ['manufacturing-intent', 'Cylindrical geometry alone does not establish hole intent.', 'Aus der Zylindergeometrie allein lässt sich keine Bohrungsabsicht ableiten.'],
    ['setup-accessibility', 'Tool approach and accessibility are unknown.', 'Werkzeuganfahrt und Zugänglichkeit sind unbekannt.'],
  ],
  'planar-face': [
    ['verified-geometry', 'Native BRep surface is planar.', 'Die native BRep-Oberfläche ist planar.'],
    ['limitation', 'Planarity does not establish pocket, facing or other machining intent.', 'Die Ebenheit belegt weder eine Taschenbearbeitung noch Planfräsen oder eine andere Bearbeitungsabsicht.'],
    ['limitation', 'Accessibility and material-side interpretation are unresolved.', 'Zugänglichkeit und Zuordnung der Materialseite sind ungeklärt.'],
    ['facing-surface', 'The planar face could be interpreted as a facing surface only with explicit user intent and material-side evidence.', 'Die planare Fläche kommt nur dann zum Planfräsen infrage, wenn der Benutzer dies ausdrücklich beabsichtigt und die Materialseite nachgewiesen ist.'],
    ['pocket-floor', 'The planar face could be interpreted as a pocket floor only when complete enclosing boundaries, depth intent and accessibility are independently established.', 'Die planare Fläche kommt nur dann als Taschenboden infrage, wenn vollständige umschließende Begrenzungen, beabsichtigte Tiefe und Zugänglichkeit unabhängig voneinander nachgewiesen sind.'],
    ['reference-surface', 'The planar face could instead be a finished or reference surface requiring no removal.', 'Die planare Fläche kann auch eine Fertig- oder Bezugsfläche sein, die keinen Abtrag erfordert.'],
    ['manufacturing-intent', 'Planarity does not establish facing, pocketing or preservation intent.', 'Aus der Ebenheit folgt nicht, ob die Fläche plangefräst, als Tasche bearbeitet oder erhalten werden soll.'],
    ['material-removal-side', 'The material-removal side is unknown.', 'Die Seite des Materialabtrags ist unbekannt.'],
    ['setup-accessibility', 'Setup access is not established.', 'Die Zugänglichkeit in der Aufspannung ist nicht nachgewiesen.'],
  ],
  'contour-wire': [
    ['verified-geometry', 'Connected open native BRep wire on a horizontal planar face.', 'Zusammenhängender offener nativer BRep-Kantenzug auf einer horizontalen planaren Fläche.', 'open'],
    ['verified-geometry', 'Connected closed native BRep wire on a horizontal planar face.', 'Zusammenhängender geschlossener nativer BRep-Kantenzug auf einer horizontalen planaren Fläche.', 'closed'],
    ['limitation', 'Contour candidacy does not prove machinability or select an inside/outside interpretation.', 'Ein Konturkandidat belegt weder die Bearbeitbarkeit noch die Wahl zwischen Innen- und Außenbearbeitung.'],
    ['limitation', 'Production contouring still requires explicit stepWireId selection and normal preflight.', 'Für die Konturbearbeitung in der Fertigung sind weiterhin die ausdrückliche Auswahl von stepWireId und die reguläre Vorprüfung erforderlich.'],
    ['open-profile-machining', 'The verified open wire may be interpreted as a contour only after explicit user selection and intent.', 'Der verifizierte offene Kantenzug darf erst nach ausdrücklicher Auswahl und Festlegung der Bearbeitungsabsicht durch den Benutzer als Kontur interpretiert werden.', 'open'],
    ['closed-profile-machining', 'The verified closed wire may be interpreted as a contour only after explicit user selection and intent.', 'Der verifizierte geschlossene Kantenzug darf erst nach ausdrücklicher Auswahl und Festlegung der Bearbeitungsabsicht durch den Benutzer als Kontur interpretiert werden.', 'closed'],
    ['bounded-region-boundary', 'The closed wire may delimit a region, but boundary role and removal intent are not proven.', 'Der geschlossene Kantenzug kann eine Region begrenzen. Seine Rolle als Begrenzung und die Abtragsabsicht sind jedoch nicht bewiesen.', 'closed'],
    ['manufacturing-intent', 'Wire topology does not establish contour machining intent.', 'Die Topologie des Kantenzugs belegt keine Absicht zur Konturbearbeitung.'],
    ['inside-outside-interpretation', 'Inside, outside or on-line interpretation is not selected.', 'Die Bearbeitung innen, außen oder auf der Kontur ist nicht festgelegt.'],
    ['explicit-user-selection', 'Production contouring requires explicit wire selection.', 'Für die Konturbearbeitung in der Fertigung ist die ausdrückliche Auswahl des Kantenzugs erforderlich.'],
    ['setup-accessibility', 'Tool access and collision clearance are unknown.', 'Werkzeugzugang und Kollisionsabstand sind unbekannt.'],
  ],
  'planar-region': [
    ['verified-geometry', 'Horizontal planar BRep face has a closed outer boundary.', 'Die horizontale planare BRep-Fläche hat eine geschlossene äußere Begrenzung.'],
    ['verified-geometry', 'Contained closed wires are preserved as islands.', 'Enthaltene geschlossene Kantenzüge bleiben als Inseln erhalten.', 'islands'],
    ['limitation', 'A bounded planar region is not proof of pocket intent.', 'Eine begrenzte planare Region ist kein Nachweis einer beabsichtigten Taschenbearbeitung.'],
    ['limitation', 'Production pocketing still requires explicit stepFaceId selection and normal preflight.', 'Für das Taschenfräsen in der Fertigung sind weiterhin die ausdrückliche Auswahl von stepFaceId und die reguläre Vorprüfung erforderlich.'],
    ['pocket-region', 'The complete bounded horizontal region may be interpreted as a pocket only with explicit depth and removal intent.', 'Die vollständig begrenzte horizontale Region kommt nur bei ausdrücklich festgelegter Tiefe und Abtragsabsicht als Tasche infrage.'],
    ['planar-clearing-region', 'The same region may instead describe another explicitly selected planar clearing intent; no operation is chosen.', 'Dieselbe Region kann auch eine andere ausdrücklich gewählte ebene Ausräumbearbeitung beschreiben. Es ist keine Operation ausgewählt.'],
    ['manufacturing-intent', 'A bounded planar region does not prove pocket intent.', 'Eine begrenzte planare Region beweist keine Absicht zum Taschenfräsen.'],
    ['pocket-depth', 'Pocket depth and termination are not established by the region.', 'Tiefe und Abschluss der Tasche sind durch die Region nicht nachgewiesen.'],
    ['entry-suitability', 'Entry suitability is unknown.', 'Die Eignung für den Werkzeugeintritt ist unbekannt.'],
    ['explicit-user-selection', 'Production pocketing requires explicit face selection.', 'Für das Taschenfräsen in der Fertigung ist die ausdrückliche Auswahl der Fläche erforderlich.'],
    ['setup-accessibility', 'Tool and holder accessibility are unknown.', 'Die Zugänglichkeit für Werkzeug und Halter ist unbekannt.'],
  ],
  'unresolved-boundary': [
    ['verified-geometry', 'Native planar-face wire is present but cannot support a complete inventory boundary measurement.', 'Ein nativer Kantenzug der planaren Fläche ist vorhanden. Er reicht für eine vollständige Vermessung der Begrenzung im Inventar nicht aus.'],
    ['limitation', 'At least one native curve kind is unsupported by existing contour reconstruction.', 'Die bestehende Konturrekonstruktion unterstützt mindestens eine native Kurvenart nicht.', 'unsupported-curve'],
    ['limitation', 'The native wire is marked closed, but the reconstructed edge chain has a geometric endpoint gap.', 'Der native Kantenzug ist als geschlossen markiert, aber zwischen den Endpunkten der rekonstruierten Kantenkette liegt eine Lücke.', 'geometric-closure-mismatch'],
    ['limitation', 'Boundary geometry is not consistently located on the claimed horizontal plane.', 'Die Begrenzung liegt nicht durchgehend auf der angegebenen horizontalen Ebene.', 'plane-inconsistent'],
    ['limitation', 'The existing contour helper could not reconstruct one connected boundary chain.', 'Die vorhandene Konturrekonstruktion konnte keine zusammenhängende Begrenzungskette bilden.', 'reconstruction-failed'],
    ['limitation', 'No area or island-count measurement is published for this unresolved boundary.', 'Für diese ungeklärte Begrenzung werden weder Fläche noch Inselanzahl angegeben.'],
    ['geometry-support', 'The native curve kind is unsupported by existing boundary reconstruction.', 'Die bestehende Rekonstruktion der Begrenzung unterstützt die native Kurvenart nicht.', 'unsupported-curve'],
    ['geometry-support', 'The native boundary cannot be reconstructed as complete verified geometry.', 'Die native Begrenzung lässt sich nicht als vollständige verifizierte Geometrie rekonstruieren.', 'geometric-closure-mismatch'],
    ['geometry-support', 'The native boundary cannot be reconstructed as complete verified geometry.', 'Die native Begrenzung lässt sich nicht als vollständige verifizierte Geometrie rekonstruieren.', 'plane-inconsistent'],
    ['geometry-support', 'The native boundary cannot be reconstructed as complete verified geometry.', 'Die native Begrenzung lässt sich nicht als vollständige verifizierte Geometrie rekonstruieren.', 'reconstruction-failed'],
    ['manufacturing-intent', 'Incomplete boundary geometry cannot support a manufacturing interpretation.', 'Die unvollständige Begrenzungsgeometrie erlaubt keine Fertigungsinterpretation.'],
    ['setup-accessibility', 'Setup accessibility is not evaluated for unresolved geometry.', 'Bei ungeklärter Geometrie wird die Zugänglichkeit in der Aufspannung nicht bewertet.'],
  ],
};

const boundaryReasons = new Set(geometryTexts['unresolved-boundary'].map(([, , , context]) => context));

export function geometryMessage(feature: StepClassifiedFeature, ...[field, item]: Statement): string {
  const original = field === 'limitation' ? item
    : field === 'interpretation' ? item.explanation : item.statement;
  const kind = field === 'limitation' ? 'limitation' : item.kind;
  const texts = geometryTexts[feature.geometryKind];
  if (!Array.isArray(texts)) return original;
  if (feature.geometryKind === 'unresolved-boundary' &&
      !boundaryReasons.has(feature.geometry.resolution)) return original;
  if (feature.geometryKind === 'contour-wire' &&
      feature.geometry.topology !== 'open' && feature.geometry.topology !== 'closed') return original;
  if (field === 'evidence' && item.kind !== 'verified-geometry' && item.kind !== 'recognition-specific') return original;
  if (field === 'interpretation' && item.status !== 'plausible-unproven') return original;
  const context = feature.geometryKind === 'planar-region' && feature.geometry.islandCount > 0 ? 'islands'
    : feature.geometryKind === 'contour-wire' ? feature.geometry.topology
    : feature.geometryKind === 'unresolved-boundary' ? feature.geometry.resolution : undefined;
  return texts.find(([id, source, , required]) =>
    id === kind && source === original && (required === undefined || required === context)
  )?.[2] ?? original;
}

const assessmentReasons = new Map<string, string>([
  ['The existing Advisor feasibility screen is unavailable for this context.', 'Die vorhandene Advisor-Vorprüfung ist für diesen Kontext nicht verfügbar.'],
  ['The existing Advisor does not assess this geometric feature kind.', 'Der vorhandene Advisor bewertet diese geometrische Merkmalsart nicht.'],
  ['The feasibility association is ambiguous.', 'Die Zuordnung der Bewertung ist mehrdeutig.'],
  ['No trustworthy matching feasibility finding exists.', 'Es liegt kein verlässliches passendes Prüfungsergebnis vor.'],
]);

const overviewErrors = new Map<string, string>([
  ['A verified current Advisor context is required.', 'Ein verifizierter aktueller Advisor-Kontext ist erforderlich.'],
  ['The feasibility report has no verified reviewed-context snapshot.', 'Dem Bewertungsbericht fehlt ein verifizierter Stand des geprüften Kontexts.'],
  ['STEP feature inventory is unavailable.', 'Das STEP-Merkmalsinventar ist nicht verfügbar.'],
  ['STEP feature classification is unavailable.', 'Die STEP-Merkmalsklassifikation ist nicht verfügbar.'],
  ['The existing Advisor feasibility report is unavailable.', 'Der vorhandene Advisor-Bewertungsbericht ist nicht verfügbar.'],
  ['Advisor context changed after feasibility review; feature associations are stale.', 'Der Advisor-Kontext hat sich seit der Vorprüfung geändert. Die Merkmalszuordnungen sind veraltet.'],
  ['Advisor geometry identity is not a verified source-content identity.', 'Die Geometrieidentität des Advisors ist nicht als Identität des Quellinhalts verifiziert.'],
  ['Inventory, classification and Advisor orientations do not match.', 'Die Ausrichtungen von Inventar, Klassifikation und Advisor stimmen nicht überein.'],
  ['Inventory and classification feature counts do not match.', 'Inventar und Klassifikation enthalten unterschiedlich viele Merkmale.'],
  ['Feasibility report material does not match the reviewed Advisor context.', 'Das Material im Bewertungsbericht stimmt nicht mit dem geprüften Advisor-Kontext überein.'],
  ['STEP feature classification requires a non-null inventory object.', 'Die STEP-Klassifikation benötigt ein Inventarobjekt, das nicht null ist.'],
  ['STEP feature classification requires inventory version 1.', 'Die STEP-Klassifikation benötigt Inventarversion 1.'],
  ['STEP feature classification requires a STEP/BRep inventory source.', 'Die STEP-Klassifikation benötigt ein Inventar aus STEP/BRep.'],
  ['STEP feature classification requires an orientation object.', 'Die STEP-Klassifikation benötigt ein Ausrichtungsobjekt.'],
  ['STEP feature classification requires finite numeric orientation components.', 'Die STEP-Klassifikation benötigt endliche numerische Ausrichtungskomponenten.'],
  ['STEP feature classification requires an entries array.', 'Die STEP-Klassifikation benötigt ein Array für entries.'],
  ['STEP inventory contains duplicate feature identities.', 'Das STEP-Inventar enthält doppelte Merkmalsidentitäten.'],
]);

const entryErrors = new Map<string, string>([
  ['stable featureId is missing.', 'Stabile featureId fehlt.'],
  ['STEP/BRep source marker is invalid.', 'STEP/BRep-Quellkennzeichnung ist ungültig.'],
  ['native source references are invalid or not deterministically ordered.', 'Native Quellreferenzen sind ungültig oder nicht deterministisch sortiert.'],
  ['verified geometric evidence is missing.', 'Verifizierte geometrische Nachweise fehlen.'],
  ['limitations are invalid.', 'Einschränkungen sind ungültig.'],
  ['recognized-hole inventory classification is inconsistent.', 'Inventarklassifikation der erkannten Bohrung ist widersprüchlich.'],
  ['recognition-specific boundary references are invalid.', 'Erkennungsspezifische Begrenzungsreferenzen sind ungültig.'],
  ['recognized-hole source topology is incomplete or inconsistent.', 'Quelltopologie der erkannten Bohrung ist unvollständig oder widersprüchlich.'],
  ['recognized-hole measurements are incomplete or invalid.', 'Messwerte der erkannten Bohrung sind unvollständig oder ungültig.'],
  ['cylinder inventory classification is inconsistent.', 'Inventarklassifikation des Zylinders ist widersprüchlich.'],
  ['cylindrical source topology is incomplete.', 'Quelltopologie des Zylinders ist unvollständig.'],
  ['cylindrical measurements are incomplete or invalid.', 'Messwerte des Zylinders sind unvollständig oder ungültig.'],
  ['planar-face inventory classification is inconsistent.', 'Inventarklassifikation der planaren Fläche ist widersprüchlich.'],
  ['planar-face source topology is incomplete.', 'Quelltopologie der planaren Fläche ist unvollständig.'],
  ['planar-face measurements are incomplete or invalid.', 'Messwerte der planaren Fläche sind unvollständig oder ungültig.'],
  ['contour inventory classification is inconsistent.', 'Inventarklassifikation der Kontur ist widersprüchlich.'],
  ['contour source topology is incomplete.', 'Quelltopologie der Kontur ist unvollständig.'],
  ['contour measurements are incomplete or invalid.', 'Messwerte der Kontur sind unvollständig oder ungültig.'],
  ['planar-region inventory classification is inconsistent.', 'Inventarklassifikation der planaren Region ist widersprüchlich.'],
  ['planar-region source topology is incomplete.', 'Quelltopologie der planaren Region ist unvollständig.'],
  ['planar-region measurements are incomplete or invalid.', 'Messwerte der planaren Region sind unvollständig oder ungültig.'],
  ['unresolved-boundary inventory classification is inconsistent.', 'Inventarklassifikation der ungeklärten Begrenzung ist widersprüchlich.'],
  ['unresolved-boundary source topology is incomplete.', 'Quelltopologie der ungeklärten Begrenzung ist unvollständig.'],
  ['unresolved-boundary reason is missing or invalid.', 'Grund für die ungeklärte Begrenzung fehlt oder ist ungültig.'],
  ['unsupported inventory feature kind.', 'Nicht unterstützte Merkmalsart im Inventar.'],
  ['entry must be a non-null object.', 'Eintrag muss ein Objekt ungleich null sein.'],
  ['featureId must be a string.', 'featureId muss eine Zeichenkette sein.'],
  ['source must be a string.', 'source muss eine Zeichenkette sein.'],
  ['kind must be a string discriminant.', 'kind muss eine Zeichenkette zur Typunterscheidung sein.'],
  ['classification must be a string discriminant.', 'classification muss eine Zeichenkette zur Typunterscheidung sein.'],
  ['sourceReferences must contain faceIds, wireIds and edgeIds arrays.', 'sourceReferences muss die Arrays faceIds, wireIds und edgeIds enthalten.'],
  ['recognized holes require recognitionEvidenceReferences arrays.', 'Erkannte Bohrungen erfordern Arrays für recognitionEvidenceReferences.'],
  ['measurements must be a non-null object.', 'measurements muss ein Objekt ungleich null sein.'],
  ['evidence must be an array.', 'evidence muss ein Array sein.'],
  ['limitations must be an array.', 'limitations muss ein Array sein.'],
]);

const sourceErrors = new Map<string, string>([
  ['STEP Manufacturing Features benötigen einen STEP/BRep-Import.', 'STEP-Fertigungsmerkmale erfordern einen STEP/BRep-Import.'],
  ['STEP Manufacturing Features benötigen natives BRep als Source of Truth.', 'STEP-Fertigungsmerkmale erfordern das native BRep als maßgebliche Datenquelle.'],
  ['Der native STEP-Import liefert keine Manufacturing-Face-Semantik.', 'Der native STEP-Import liefert keine Fertigungsinformationen zu Flächen.'],
  ['Der native STEP-Import liefert keine Manufacturing-Edge-Semantik.', 'Der native STEP-Import liefert keine Fertigungsinformationen zu Kanten.'],
  ['Der native STEP-Import liefert keine Manufacturing-Wire-Topologie.', 'Der native STEP-Import liefert keine Topologie der Kantenzüge für die Fertigung.'],
  ['STEP Manufacturing Faces enthalten doppelte faceIds.', 'Die STEP-Fertigungsflächen enthalten doppelte faceIds.'],
  ['STEP Manufacturing Edges enthalten doppelte edgeIds.', 'Die STEP-Fertigungskanten enthalten doppelte edgeIds.'],
  ['STEP Manufacturing Wires enthalten doppelte wireIds.', 'Die STEP-Kantenzüge enthalten doppelte wireIds.'],
]);

const faceErrors = new Map<string, string>([
  ['ungültige faceId.', 'ungültige faceId.'],
  ['Ebenenursprung fehlt oder ist ungültig.', 'Ebenenursprung fehlt oder ist ungültig.'],
  ['Ebenennormale fehlt oder ist nicht normiert.', 'Ebenennormale fehlt oder ist nicht normiert.'],
  ['Zylinderachspunkt fehlt oder ist ungültig.', 'Zylinderachspunkt fehlt oder ist ungültig.'],
  ['Zylinderachse fehlt oder ist nicht normiert.', 'Zylinderachse fehlt oder ist nicht normiert.'],
  ['Zylinderradius muss größer als 0 sein.', 'Zylinderradius muss größer als 0 sein.'],
  ['Kugelmittelpunkt fehlt oder ist ungültig.', 'Kugelmittelpunkt fehlt oder ist ungültig.'],
  ['Kugelachse fehlt oder ist nicht normiert.', 'Kugelachse fehlt oder ist nicht normiert.'],
  ['Kugel-X-Achse fehlt oder ist nicht normiert.', 'Kugel-X-Achse fehlt oder ist nicht normiert.'],
  ['Kugel-Y-Achse fehlt oder ist nicht normiert.', 'Kugel-Y-Achse fehlt oder ist nicht normiert.'],
  ['Kugelachse und Kugel-X-Achse sind nicht orthogonal.', 'Kugelachse und Kugel-X-Achse sind nicht orthogonal.'],
  ['Kugelachse und Kugel-Y-Achse sind nicht orthogonal.', 'Kugelachse und Kugel-Y-Achse sind nicht orthogonal.'],
  ['Kugel-X- und Kugel-Y-Achse sind nicht orthogonal.', 'Kugel-X- und Kugel-Y-Achse sind nicht orthogonal.'],
  ['Kugelradius muss größer als 0 sein.', 'Kugelradius muss größer als 0 sein.'],
]);

const edgeErrors = new Map<string, string>([
  ['ungültige edgeId.', 'ungültige edgeId.'],
  ['native Degenerated-Semantik fehlt.', 'Native Kennzeichnung für degenerierte Kanten fehlt.'],
  ['Start-/Endpunkt fehlt oder ist ungültig.', 'Start-/Endpunkt fehlt oder ist ungültig.'],
  ['native Lage der degenerierten Kante fehlt oder ist ungültig.', 'native Lage der degenerierten Kante fehlt oder ist ungültig.'],
  ['Start-/Endpunkt einer degenerierten Kante widerspricht der nativen Degenerated-Location.', 'Start-/Endpunkt einer degenerierten Kante widerspricht der nativen Lage der degenerierten Kante.'],
  ['nicht degenerierte Kante darf keine Degenerated-Location tragen.', 'Nicht degenerierte Kante darf keine Lage einer degenerierten Kante tragen.'],
  ['optionaler Kurvenmittelpunkt ist ungültig.', 'optionaler Kurvenmittelpunkt ist ungültig.'],
  ['optionale Kurvenachse ist ungültig oder nicht normiert.', 'optionale Kurvenachse ist ungültig oder nicht normiert.'],
  ['optionaler Kurvenradius muss größer als 0 sein.', 'optionaler Kurvenradius muss größer als 0 sein.'],
  ['Kreismittelpunkt fehlt.', 'Kreismittelpunkt fehlt.'],
  ['Kreisachse fehlt oder ist nicht normiert.', 'Kreisachse fehlt oder ist nicht normiert.'],
  ['Kreisradius muss größer als 0 sein.', 'Kreisradius muss größer als 0 sein.'],
]);

const wireErrors = new Map<string, string>([
  ['ungültige faceId.', 'ungültige faceId.'],
  ['enthält keine Kanten.', 'enthält keine Kanten.'],
  ['enthält ungültige edgeId.', 'enthält ungültige edgeId.'],
]);

// Preserve the original parameter spelling. Match the complete diagnostic, including
// the suffix, before translating any part of it.
const indexedDiagnostics = [
  [/^STEP BRep Face (0|[1-9]\d*): (.+)$/u, 'STEP-BRep-Fläche', faceErrors],
  [/^STEP BRep Edge (0|[1-9]\d*): (.+)$/u, 'STEP-BRep-Kante', edgeErrors],
  [/^STEP Wire (-?(?:0|[1-9]\d*)): (.+)$/u, 'STEP-Kantenzug', wireErrors]
] as const;

export function overviewError(original: string): string {
  const fixed = overviewErrors.get(original) ?? sourceErrors.get(original);
  if (fixed !== undefined) return fixed;
  const feature = /^Feature (0|[1-9]\d*) does not preserve its G1 identity, kind and native source references\.$/u.exec(original);
  if (feature) return `Merkmal ${feature[1]} stimmt in Identität, Art oder nativen Quellreferenzen nicht mit G1 überein.`;
  const entry = /^STEP inventory entry (0|[1-9]\d*): (.+)$/u.exec(original);
  if (entry) {
    const suffix = entryErrors.get(entry[2]);
    return suffix === undefined ? original : `STEP-Inventareintrag ${entry[1]}: ${suffix}`;
  }
  return nativeDiagnostic(original);
}

function nativeDiagnostic(original: string): string {
  for (const [pattern, prefix, suffixes] of indexedDiagnostics) {
    const parts = pattern.exec(original);
    if (!parts) continue;
    const suffix = suffixes.get(parts[2]);
    return suffix === undefined ? original : `${prefix} ${parts[1]}: ${suffix}`;
  }
  const count = /^STEP Manufacturing (Face|Edge) Count (0|[1-9]\d*) stimmt nicht mit BRep \1 Count (-?(?:0|[1-9]\d*)) überein\.$/u.exec(original);
  if (count) {
    const label = count[1] === 'Face' ? 'Flächen' : 'Kanten';
    return `Anzahl der STEP-${label} für die Fertigung (${count[2]}) stimmt nicht mit der Anzahl der BRep-${label} (${count[3]}) überein.`;
  }
  return original;
}

export const assessmentReason = (original: string): string => assessmentReasons.get(original) ?? original;

const candidateNotices = new Map<string, string>([
  ['Schneidenlänge nicht nachgewiesen oder kürzer als Featuretiefe.', 'Schneidenlänge nicht nachgewiesen oder kürzer als die Bohrungstiefe.'],
  ['Auskragung nicht nachgewiesen oder unzureichend.', 'Werkzeugauskraglänge nicht nachgewiesen oder unzureichend.'],
  ['Helix-Eintauchfähigkeit, Freiraum und Preflight noch nicht geprüft.', 'Helix-Eintauchfähigkeit, Freiraum und Vorprüfung noch nicht geprüft.'],
  ['Bohrtiefe, Werkzeugspitze, Freiraum und vollständiger Preflight noch nicht geprüft.', 'Bohrtiefe, Werkzeugspitze, Freiraum und vollständige Vorprüfung noch nicht geprüft.'],
]);

export const candidateNotice = (original: string): string => candidateNotices.get(original) ?? original;

const proposalNotices = new Map<string, string>([
  ['Nur Operationsvorschlag: Geometrie, Maschinenraum, Werkzeugweg und Preflight nicht freigegeben.', 'Nur bedingter Operationsvorschlag: Geometrie, Maschinenraum, Werkzeugbahn und Vorprüfung nicht freigegeben.'],
]);

export const proposalCaution = (original: string): string => proposalNotices.get(original) ?? original;

const reportNotes = new Map<string, string>([
  ['Nur Vorprüfung erkannter Zylinderfeatures; keine Fertigungs- oder Kollisionsfreigabe.', 'Nur Vorprüfung erkannter Zylindermerkmale; keine Fertigungs- oder Kollisionsfreigabe.'],
  ['Werkzeug-Eignung zum Helix-Eintauchen und vollständige Maschinen-/Halterkollision sind nicht nachgewiesen.', 'Die Eignung des Werkzeugs für das Helix-Eintauchen und die vollständige Kollisionsprüfung für Maschine und Halter sind nicht nachgewiesen.'],
  ['Keine sicher erkannten Bohrungen; keine Aussage zur Fertigbarkeit anderer Features.', 'Keine sicher erkannten Bohrungen; keine Aussage zur Fertigbarkeit anderer Merkmale.'],
]);

export function reportNote(original: string): string {
  const known = reportNotes.get(original);
  if (known !== undefined) return known;
  // Source validation can collect several errors into one report note.
  const parts = original.split(' | ');
  const translated = parts.map(part => sourceErrors.get(part) ?? nativeDiagnostic(part));
  return translated.every((value, i) => value !== parts[i]) ? translated.join(' | ') : original;
}

type Check = ProposalReview['checks'][number];

export function reviewLabel(check: Check): string {
  return check.status === 'open' && check.label === 'Werkzeugweg und Preflight' &&
    check.reason === 'Kein Werkzeugweg erzeugt oder durch den Produktions-Preflight geprüft.' ? 'Werkzeugbahn und Vorprüfung' : check.label;
}

export function reviewReason(check: Check): string {
  if (check.status !== 'open') return check.reason;
  if (check.label === 'Werkzeug und Schneidenlänge' && check.reason === 'Reale Werkzeuggeometrie und Auskragung noch nicht nachgewiesen.')
    return 'Reale Werkzeuggeometrie und Werkzeugauskraglänge noch nicht nachgewiesen.';
  if (check.label === 'Werkzeugweg und Preflight' && check.reason === 'Kein Werkzeugweg erzeugt oder durch den Produktions-Preflight geprüft.')
    return 'Keine Werkzeugbahn erzeugt oder durch die Produktionsvorprüfung geprüft.';
  return check.reason;
}
