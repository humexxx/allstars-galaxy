/** Who the module mascot is drawn as. The first one is the app's own figure and the default. */
export const MASCOT_CHARACTERS = [
  "explorer",
  "fox",
  "frog",
  "robot",
  "cat",
  "penguin",
  "beagle",
  "ninja",
  "fighter",
  "ranger",
  "spark",
  "messi",
  "einstein",
  "buffett",
] as const;

export type MascotCharacter = (typeof MASCOT_CHARACTERS)[number];

export const DEFAULT_MASCOT_CHARACTER: MascotCharacter = "explorer";

export const MASCOT_CHARACTER_LABELS: Record<MascotCharacter, string> = {
  explorer: "Explorer",
  fox: "Fox",
  frog: "Frog",
  robot: "Robot",
  cat: "Cat",
  penguin: "Penguin",
  beagle: "Beagle",
  ninja: "Ninja",
  fighter: "Fighter",
  ranger: "Ranger",
  spark: "Spark",
  messi: "Messi",
  einstein: "Einstein",
  buffett: "Buffett",
};

export type UserPreferences = {
  showContextAvatar: boolean;
  mascotCharacter: MascotCharacter;
  /** Net-worth milestones annotated on the projection charts. */
  financeMilestones: number[];
};
