/**
 * area-core as a library: the same checks as the command line, on data already loaded.
 */
export { extractCatalog, sameEvents, SDK_SINKS } from './catalog.ts';
export type { CatalogStats, ExtractOptions, ExtractResult, Extraction, Unresolved } from './catalog.ts';
export { checkNames } from './check-names.ts';
export type { NamedEvent, NamesResult } from './check-names.ts';
export { checkPlan, propertyFindings } from './check-plan.ts';
export { alignmentFindings, declaredVersion, pluginVersions } from './alignment.ts';
export { checkLegacyClosure, compareLegacy } from './closure.ts';
export type { ClosureResult } from './closure.ts';
export { groupFindings } from './findings.ts';
export type { FindingGroup } from './findings.ts';
export { inventorySkeleton } from './inventory.ts';
export { mapCatalog } from './mapping.ts';
export { toFrench } from './messages.ts';
export type { Fill, Mapping, MappedParam } from './mapping.ts';
export { handle as handleMcpMessage, serve as serveMcp } from './mcp.ts';
export { MODEL_TASKS, modelStatus, recommendedModels, statusAmong, VALIDATED_MODELS } from './models.ts';
export type { ModelStatus, ModelTask, ValidatedModel } from './models.ts';
export { expectations, mechanicStates } from './mvt.ts';
export type { Expectation, MechanicSignal, MechanicState } from './mvt.ts';
export { checkEventName, checkPropertyName, checkValue } from './naming.ts';
export type { NameIssue } from './naming.ts';
export { loadProject, CONTEXT_FILE, DEFAULT_CATALOG, DIAGNOSTIC_FILE, INVENTORY_FILE, LEGACY_DRAFT_FILE, LEGACY_FILE, PLAN_FILE } from './project.ts';
export type { Project } from './project.ts';
export { AREA_VERSION } from './registry.ts';
export { changedScreensWithoutTracking, scan } from './scan.ts';
export type { ScanResult, Screen } from './scan.ts';
export { escapeHtml, renderReport } from './report.ts';
export type { ReportLang, ReportOptions } from './report.ts';
export { score } from './score.ts';
export type { ScoreInput } from './score.ts';
export { SCHEMA_NAMES, SCHEMA_VERSION, validateAgainst } from './schemas.ts';
export type * from './types.ts';
export { VERSION } from './version.ts';
