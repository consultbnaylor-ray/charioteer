export function normalizeBuildProfile(profile: string | undefined): string;
export function isTestFlightProfile(profile: string | undefined): boolean;
export function isStoreProfile(profile: string | undefined): boolean;
export function speechOnForProfile(profile: string | undefined, gatePassed: boolean): boolean;
export function backgroundModesForBuild(
  profile: string | undefined,
  modes: readonly string[],
  gatePassed: boolean,
): string[];
export const SPOKEN_LOCATION_PHRASE: string;
export const SILENT_LOCATION_PHRASE: string;
export function locationPurposeForBuild<T>(profile: string | undefined, text: T, gatePassed: boolean): T;
