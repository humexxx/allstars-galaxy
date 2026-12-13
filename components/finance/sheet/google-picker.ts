"use client";

/** The slice of Google's picker this app uses; the library ships no types. */
type PickerDocument = { id: string; name?: string };
type PickerResponse = { action: string; docs?: PickerDocument[] };
type PickerView = { setMode: (mode: unknown) => PickerView; setIncludeFolders: (on: boolean) => PickerView };
type PickerBuilder = {
  addView: (view: PickerView) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setTitle: (title: string) => PickerBuilder;
  setCallback: (callback: (response: PickerResponse) => void) => PickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
};
type PickerApi = {
  PickerBuilder: new () => PickerBuilder;
  DocsView: new (viewId: unknown) => PickerView;
  ViewId: { SPREADSHEETS: unknown };
  DocsViewMode: { LIST: unknown };
  Action: { PICKED: string; CANCEL: string };
};
type GoogleWindow = Window & {
  gapi?: { load: (name: string, callback: () => void) => void };
  google?: { picker?: PickerApi };
};

let loading: Promise<PickerApi> | null = null;

/** Google's script, fetched the first time somebody chooses a spreadsheet. */
function loadPicker(): Promise<PickerApi> {
  loading ??= new Promise<PickerApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onerror = () => reject(new Error("Google's file picker could not be loaded"));
    script.onload = () => {
      const w = window as GoogleWindow;
      w.gapi?.load("picker", () => {
        const api = (window as GoogleWindow).google?.picker;
        if (api) resolve(api);
        else reject(new Error("Google's file picker could not be loaded"));
      });
    };
    document.head.append(script);
  }).catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

export type PickerAccess = { accessToken: string; apiKey: string; appId: string };

/**
 * Opens Google's own file picker on the user's spreadsheets and resolves with
 * the one they chose, or null when they closed it. Choosing a file there is
 * what grants the app access to it.
 */
export async function pickSpreadsheet(access: PickerAccess): Promise<{ id: string; name: string | null } | null> {
  const api = await loadPicker();
  return new Promise((resolve) => {
    new api.PickerBuilder()
      .addView(new api.DocsView(api.ViewId.SPREADSHEETS).setMode(api.DocsViewMode.LIST).setIncludeFolders(false))
      .setOAuthToken(access.accessToken)
      .setDeveloperKey(access.apiKey)
      .setAppId(access.appId)
      .setTitle("Choose a spreadsheet")
      .setCallback((response) => {
        if (response.action === api.Action.PICKED) {
          const doc = response.docs?.[0];
          resolve(doc ? { id: doc.id, name: doc.name ?? null } : null);
        } else if (response.action === api.Action.CANCEL) {
          resolve(null);
        }
      })
      .build()
      .setVisible(true);
  });
}
