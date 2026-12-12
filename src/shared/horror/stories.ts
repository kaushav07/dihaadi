import { SHOW_CHAPTERS } from "./aakhri-show";
import { CHAPTERS, type Chapter } from "./chapters";

export type StoryId = "nauvi" | "aakhri-show";

export type Story = {
  id: StoryId;
  /** Shown in the story picker. */
  name: string;
  /** The title earned by a full run. */
  title: string;
  /** Economy moodEvents key that the passport stamp reads. */
  stampEvent: string;
  stampName: string;
  chapters: readonly Chapter[];
};

/** The first story is the default: old single-state docs and requests without a story land there. */
export const STORIES: readonly Story[] = [
  {
    id: "nauvi",
    name: "Nauvi Chitthi",
    title: "Nauvi Chitthi",
    stampEvent: "raat-ka-raja",
    stampName: "Raat ka Raja",
    chapters: CHAPTERS,
  },
  {
    id: "aakhri-show",
    name: "Aakhri Show",
    title: "Aakhri Show",
    stampEvent: "mall-ka-bhoot",
    stampName: "Mall ka Bhoot",
    chapters: SHOW_CHAPTERS,
  },
];

export const DEFAULT_STORY: StoryId = "nauvi";

export const storyById = (id: string): Story | undefined => STORIES.find((s) => s.id === id);
