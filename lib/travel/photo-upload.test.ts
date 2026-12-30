import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn(async () => ({ error: null as { message: string } | null }));
const createClient = vi.fn(() => ({
  auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
  storage: {
    from: () => ({ upload, getPublicUrl: (key: string) => ({ data: { publicUrl: `https://x/${key}` } }) }),
  },
}));

const picture = (type = "image/png"): File => new File(["x"], "beach.PNG", { type });

/** The module with a Supabase client that arrives, or one that does not. */
async function load(client: () => Record<string, unknown>): Promise<typeof import("./photo-upload")> {
  vi.resetModules();
  vi.doMock("@/lib/supabase", client);
  return import("./photo-upload");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("uploadTripPhoto", () => {
  it("puts the picture under the user's own folder and returns where it is", async () => {
    const { uploadTripPhoto } = await load(() => ({ createClient }));
    const photo = await uploadTripPhoto(picture(), "trip-1");
    expect(photo.storagePath).toMatch(/^user-1\/trip-1\/[0-9a-f-]{36}\.png$/);
    expect(photo.url).toBe(`https://x/${photo.storagePath}`);
  });

  it("fetches the Supabase client only for a file it will send", async () => {
    const fetched = vi.fn(() => ({ createClient }));
    const { uploadTripPhoto } = await load(fetched);
    await expect(uploadTripPhoto(picture("application/pdf"), "trip-1")).rejects.toThrow("Only image files are supported");
    expect(fetched).not.toHaveBeenCalled();
    await uploadTripPhoto(picture(), "trip-1");
    expect(fetched).toHaveBeenCalledOnce();
  });

  it("says so in words when the client cannot be fetched, and keeps the other errors as they are", async () => {
    const offline = await load(() => {
      throw new Error("Failed to load chunk 123");
    });
    await expect(offline.uploadTripPhoto(picture(), "trip-1")).rejects.toThrow("Could not start the upload. Try again.");

    const { uploadTripPhoto } = await load(() => ({ createClient }));
    upload.mockResolvedValueOnce({ error: { message: "new row violates row-level security policy" } });
    await expect(uploadTripPhoto(picture(), "trip-1")).rejects.toThrow("new row violates row-level security policy");
  });
});
