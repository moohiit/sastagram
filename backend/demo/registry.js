import { User } from "../models/user.model.js";

// In-memory list of the demo world's account ids, so hot paths (notifications)
// can ask "is this the demo account or a sample account?" without a query.
// world.js refreshes it on every demo login; otherwise it is loaded lazily
// and re-read every few minutes.
const REFRESH_MS = 5 * 60 * 1000;

let registry = null; // { demoId: string | null, personaIds: Set<string>, loadedAt: number }

export const setDemoRegistry = ({ demoId, personaIds }) => {
  registry = {
    demoId: demoId ? demoId.toString() : null,
    personaIds: new Set([...personaIds].map((id) => id.toString())),
    loadedAt: Date.now(),
  };
};

export const getDemoRegistry = async () => {
  if (registry && Date.now() - registry.loadedAt < REFRESH_MS) return registry;
  try {
    const accounts = await User.find({ $or: [{ isDemo: true }, { isDemoPersona: true }] })
      .select("isDemo")
      .lean();
    setDemoRegistry({
      demoId: accounts.find((a) => a.isDemo)?._id ?? null,
      personaIds: accounts.filter((a) => !a.isDemo).map((a) => a._id),
    });
  } catch (error) {
    console.error("Demo registry lookup failed:", error.message);
    if (!registry) return { demoId: null, personaIds: new Set(), loadedAt: 0 };
  }
  return registry;
};

// Notifications are skipped when the demo account triggers them (visitors
// must not be able to fill real people's notification lists) and when a
// sample account would receive them (nobody ever reads those).
export const isSilentInDemo = async (recipientId, senderId) => {
  const { demoId, personaIds } = await getDemoRegistry();
  const recipient = recipientId.toString();
  const sender = senderId.toString();
  if (personaIds.has(recipient)) return true;
  return Boolean(demoId) && sender === demoId && recipient !== demoId;
};
