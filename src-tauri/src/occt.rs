use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrepSummary {
    pub backend: String,
    pub native_brep: bool,
    pub faces: usize,
    pub edges: usize,
    pub vertices: usize,
    pub solids: usize,
    pub surface_types: Vec<SurfaceTypeSummary>,
    #[serde(default)]
    pub cylinder_radii_mm: Vec<f64>,
    #[serde(default)]
    pub manufacturing_faces: Vec<ManufacturingFaceSummary>,
    #[serde(default)]
    pub manufacturing_edges: Vec<ManufacturingEdgeSummary>,
    #[serde(default)]
    pub manufacturing_wires: Vec<ManufacturingWireSummary>,
    #[serde(default)]
    pub display_triangles: usize,
    #[serde(default)]
    pub display_vertices: Vec<f64>,
    #[serde(default)]
    pub display_face_ids: Vec<usize>,
    #[serde(default)]
    pub display_edges: Vec<Vec<f64>>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceTypeSummary { pub kind: String, pub count: usize }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManufacturingFaceSummary {
    pub face_id: usize,
    pub kind: String,
    pub orientation: String,
    #[serde(default)] pub origin: Option<[f64; 3]>,
    #[serde(default)] pub normal: Option<[f64; 3]>,
    #[serde(default)] pub axis_origin: Option<[f64; 3]>,
    #[serde(default)] pub axis_direction: Option<[f64; 3]>,
    #[serde(default)] pub radius_mm: Option<f64>,
    #[serde(default)] pub center: Option<[f64; 3]>,
    #[serde(default)] pub x_direction: Option<[f64; 3]>,
    #[serde(default)] pub y_direction: Option<[f64; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManufacturingEdgeSummary {
    pub edge_id: usize,
    pub kind: String,
    pub orientation: String,
    pub start: [f64; 3],
    pub end: [f64; 3],
    #[serde(default)] pub center: Option<[f64; 3]>,
    #[serde(default)] pub axis_direction: Option<[f64; 3]>,
    #[serde(default)] pub radius_mm: Option<f64>,
    pub closed: bool,
    #[serde(default)] pub degenerated: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub degenerated_point: Option<[f64; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManufacturingWireSummary {
    pub wire_id: usize,
    pub face_id: usize,
    pub orientation: String,
    pub closed: bool,
    pub edge_ids: Vec<usize>,
    #[serde(default)] pub outer: bool,
}

pub trait BrepBackend { fn inspect_step(&self, path: &Path) -> Result<BrepSummary, String>; }
pub struct Occt8Backend;

#[cfg(feature = "occt-native")]
mod native {
    use super::BrepSummary;
    use serde::Deserialize;
    use std::ffi::{c_char, CStr, CString};
    use std::path::Path;
    unsafe extern "C" { fn beblog_occt_inspect_step(path: *const c_char) -> *mut c_char; fn beblog_occt_free_string(value: *mut c_char); }
    #[derive(Deserialize)] struct NativeError { error: String }
    pub fn inspect(path: &Path) -> Result<BrepSummary, String> {
        let path = path.to_str().ok_or("STEP-Pfad ist nicht als UTF-8 darstellbar")?;
        let path = CString::new(path).map_err(|_| "STEP-Pfad enthält ein ungültiges Nullbyte")?;
        let raw = unsafe { beblog_occt_inspect_step(path.as_ptr()) };
        if raw.is_null() { return Err("OCCT-Bridge konnte kein Ergebnis reservieren".into()); }
        let text = unsafe { CStr::from_ptr(raw) }.to_string_lossy().into_owned();
        unsafe { beblog_occt_free_string(raw) }
        if let Ok(error) = serde_json::from_str::<NativeError>(&text) { return Err(error.error); }
        serde_json::from_str::<BrepSummary>(&text).map_err(|e| format!("OCCT-Bridge lieferte ungültige Geometriedaten: {e}"))
    }
}

impl BrepBackend for Occt8Backend {
    fn inspect_step(&self, path: &Path) -> Result<BrepSummary, String> {
        #[cfg(feature = "occt-native")] { return native::inspect(path); }
        #[cfg(not(feature = "occt-native"))] { let _ = path; Err("Native OCCT-Unterstützung ist in diesem Build nicht aktiviert. Für STEP/BRep mit Feature `occt-native` und OCCT 8 bauen.".into()) }
    }
}

#[cfg(all(test, feature = "occt-native"))]
mod tests {
    use super::{BrepBackend, ManufacturingEdgeSummary, Occt8Backend};
    use std::{env, path::{Path, PathBuf}};
    #[test]
    fn preserves_a24_native_contract_json_fields() {
        let json = r#"{
          "backend":"OCCT 8 / native C++ bridge","nativeBrep":true,
          "faces":1,"edges":1,"vertices":1,"solids":0,
          "surfaceTypes":[{"kind":"sphere","count":1}],"cylinderRadiiMm":[],
          "manufacturingFaces":[{"faceId":0,"kind":"sphere","orientation":"forward","center":[1.0,2.0,3.0],"axisDirection":[0.0,0.0,1.0],"xDirection":[1.0,0.0,0.0],"yDirection":[0.0,1.0,0.0],"radiusMm":10.0}],
          "manufacturingEdges":[{"edgeId":0,"kind":"other","orientation":"forward","start":[1.0,2.0,13.0],"end":[1.0,2.0,13.0],"closed":true,"degenerated":true,"degeneratedPoint":[1.0,2.0,13.0]}],
          "manufacturingWires":[{"wireId":0,"faceId":0,"orientation":"forward","closed":true,"outer":true,"edgeIds":[0]}],
          "displayTriangles":0,"displayVertices":[],"displayFaceIds":[],"displayEdges":[],
          "note":"A24 transport fixture"
        }"#;
        let summary: super::BrepSummary = serde_json::from_str(json).expect("A24 native JSON must deserialize without losing manufacturing semantics");
        let sphere=&summary.manufacturing_faces[0];
        assert_eq!(sphere.center,Some([1.0,2.0,3.0]));
        assert_eq!(sphere.axis_direction,Some([0.0,0.0,1.0]));
        assert_eq!(sphere.x_direction,Some([1.0,0.0,0.0]));
        assert_eq!(sphere.y_direction,Some([0.0,1.0,0.0]));
        assert_eq!(sphere.radius_mm,Some(10.0));
        let edge=&summary.manufacturing_edges[0];
        assert!(edge.degenerated);
        assert_eq!(edge.degenerated_point,Some([1.0,2.0,13.0]));
        assert!(summary.manufacturing_wires[0].outer);
    }

    #[test]
    fn preserves_a24_a8_optional_degenerated_point_contract() {
        let regular_without_point: ManufacturingEdgeSummary = serde_json::from_value(serde_json::json!({
            "edgeId": 0, "kind": "line", "orientation": "forward",
            "start": [0.0, 0.0, 0.0], "end": [1.0, 0.0, 0.0],
            "closed": false, "degenerated": false
        })).expect("missing degeneratedPoint must deserialize as None");
        assert_eq!(regular_without_point.degenerated_point, None);
        let regular_json=serde_json::to_value(&regular_without_point).expect("regular edge must serialize");
        assert!(regular_json.get("degeneratedPoint").is_none(), "None must remain absent for the frontend");

        let point=[1.0,2.0,3.0];
        let degenerated_with_point: ManufacturingEdgeSummary = serde_json::from_value(serde_json::json!({
            "edgeId": 1, "kind": "other", "orientation": "forward",
            "start": point, "end": point, "closed": true,
            "degenerated": true, "degeneratedPoint": point
        })).expect("degenerated edge point must deserialize");
        assert_eq!(degenerated_with_point.degenerated_point, Some(point));
        let degenerated_json=serde_json::to_value(&degenerated_with_point).expect("degenerated edge must serialize");
        assert_eq!(degenerated_json["degeneratedPoint"], serde_json::json!(point), "Some(point) must remain complete");

        let degenerated_without_point: ManufacturingEdgeSummary = serde_json::from_value(serde_json::json!({
            "edgeId": 2, "kind": "other", "orientation": "forward",
            "start": point, "end": point, "closed": true, "degenerated": true
        })).expect("missing point must remain representable for fail-closed frontend validation");
        assert_eq!(degenerated_without_point.degenerated_point, None);
        assert!(serde_json::to_value(&degenerated_without_point).unwrap().get("degeneratedPoint").is_none());

        let regular_with_real_point: ManufacturingEdgeSummary = serde_json::from_value(serde_json::json!({
            "edgeId": 3, "kind": "line", "orientation": "forward",
            "start": [0.0, 0.0, 0.0], "end": [1.0, 0.0, 0.0],
            "closed": false, "degenerated": false, "degeneratedPoint": point
        })).expect("contradictory real point must survive transport for fail-closed validation");
        assert_eq!(regular_with_real_point.degenerated_point, Some(point));
        assert_eq!(serde_json::to_value(&regular_with_real_point).unwrap()["degeneratedPoint"], serde_json::json!(point));
    }

    #[test]
    fn loads_real_step_as_brep() {
        let fixture = env::var("BEBLOG_OCCT_TEST_STEP").expect("BEBLOG_OCCT_TEST_STEP must point to a real STEP fixture");
        let summary = Occt8Backend.inspect_step(Path::new(&fixture)).expect("native OCCT STEP import must succeed");
        assert!(summary.native_brep);
        assert!(summary.faces > 0 && summary.edges > 0);
        assert_eq!(summary.manufacturing_faces.len(), summary.faces);
        assert_eq!(summary.manufacturing_edges.len(), summary.edges);
        assert!(summary.manufacturing_faces.iter().enumerate().all(|(id, face)| face.face_id == id));
        assert!(summary.manufacturing_edges.iter().enumerate().all(|(id, edge)| edge.edge_id == id));
        assert!(summary.manufacturing_wires.iter().all(|wire| wire.face_id < summary.faces && !wire.edge_ids.is_empty() && wire.edge_ids.iter().all(|id| *id < summary.edges)));
        assert!(summary.manufacturing_faces.iter().filter(|f| f.kind == "plane").all(|f| f.origin.is_some() && f.normal.is_some()));
        assert!(summary.manufacturing_faces.iter().filter(|f| f.kind == "cylinder").all(|f| f.axis_origin.is_some() && f.axis_direction.is_some() && f.radius_mm.unwrap_or(0.0) > 0.0));
        assert!(summary.manufacturing_faces.iter().filter(|f| f.kind == "sphere").all(|f| f.center.is_some() && f.axis_direction.is_some() && f.x_direction.is_some() && f.y_direction.is_some() && f.radius_mm.unwrap_or(0.0) > 0.0));
        assert!(summary.manufacturing_edges.iter().filter(|e| e.degenerated).all(|e| e.degenerated_point.is_some()));
        assert!(summary.display_triangles > 0);
        assert_eq!(summary.display_vertices.len(), summary.display_triangles * 9);
        assert_eq!(summary.display_face_ids.len(), summary.display_triangles);
        assert!(!summary.display_edges.is_empty());
    }

    #[test]
    fn preserves_native_edge_slots_and_face_ids_across_missing_display_geometry() {
        let fixture = env::var_os("BEBLOG_OCCT_REFERENCE_STEP")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/011g4d1-native-reference.step"));
        let summary = Occt8Backend.inspect_step(&fixture)
            .expect("native OCCT reference fixture must import successfully");
        assert_eq!(summary.display_edges.len(), summary.edges,
            "native display edge slots must preserve the edge_map index");
        assert_eq!(summary.manufacturing_edges.len(), summary.edges);
        assert_eq!(summary.manufacturing_faces.len(), summary.faces);

        for (edge_id, edge) in summary.manufacturing_edges.iter().enumerate() {
            let points = &summary.display_edges[edge_id];
            if edge.degenerated {
                assert!(points.is_empty(), "degenerated edge {edge_id} must retain an empty display slot");
            }
            if !points.is_empty() {
                assert!(points.len() >= 6 && points.len() % 3 == 0,
                    "display edge {edge_id} must contain complete 3D points");
                for axis in 0..3 {
                    assert!((points[axis] - edge.start[axis]).abs() <= 1e-8,
                        "display edge {edge_id} start must match its manufacturing reference");
                    assert!((points[points.len() - 3 + axis] - edge.end[axis]).abs() <= 1e-8,
                        "display edge {edge_id} end must match its manufacturing reference");
                }
            }
        }
        let first_degenerated = summary.manufacturing_edges.iter().position(|edge| edge.degenerated)
            .expect("fixture must contain a native degenerated edge");
        assert!(summary.display_edges[first_degenerated].is_empty());
        assert!(summary.display_edges.iter().skip(first_degenerated + 1).filter(|points| !points.is_empty()).count() >= 2,
            "at least two later drawable edges must keep their original native slots");

        assert_eq!(summary.display_face_ids.len(), summary.display_triangles);
        let triangle_faces: std::collections::BTreeSet<_> = summary.display_face_ids.iter().copied().collect();
        assert!(triangle_faces.iter().all(|face_id| *face_id < summary.faces));
        let unmeshed_face = (0..summary.faces).find(|face_id| !triangle_faces.contains(face_id))
            .expect("fixture must contain a native face with no display triangles");
        assert!(triangle_faces.iter().any(|face_id| *face_id < unmeshed_face));
        assert!(triangle_faces.iter().any(|face_id| *face_id > unmeshed_face),
            "triangles after the unmeshed face must retain their native face IDs");
    }
}
