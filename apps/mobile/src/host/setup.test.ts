import { fakeFacade } from "../test/fake-facade";
import { seedDB } from "./setup";

describe("seedDB", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["ru-RU", "ru"],
    ["de-DE", "en"],
  ])("seeds a fresh install on a %s device in %s", async (deviceLocale, language) => {
    jest.spyOn(Intl, "DateTimeFormat").mockReturnValue({
      resolvedOptions: () => ({ locale: deviceLocale }),
    } as Intl.DateTimeFormat);
    const seedDb = jest.fn((_data: string) => Promise.resolve());
    const facade = fakeFacade({ getDbStatus: () => Promise.resolve(JSON.stringify("blank")), seedDb });

    await seedDB(
      facade,
      (descriptor) => String(descriptor),
      () => {},
    );

    expect(JSON.parse(seedDb.mock.calls[0]![0]).settings.interface.language).toBe(language);
  });

  it("clears the secrets of a deleted app before it seeds a fresh install", async () => {
    const calls: string[] = [];
    const facade = fakeFacade({
      getDbStatus: () => Promise.resolve(JSON.stringify("blank")),
      seedDb: () => void calls.push("seed"),
    });

    await seedDB(
      facade,
      (descriptor) => String(descriptor),
      () => calls.push("clear"),
    );

    expect(calls).toEqual(["clear", "seed"]);
  });

  it("seeds a fresh install whose secrets cannot be cleared", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const seedDb = jest.fn(() => Promise.resolve());
    const facade = fakeFacade({ getDbStatus: () => Promise.resolve(JSON.stringify("blank")), seedDb });

    await seedDB(
      facade,
      (descriptor) => String(descriptor),
      () => {
        throw new Error("the vault is locked");
      },
    );

    expect(seedDb).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("[secrets] the vault was not cleared", expect.any(Error));
  });

  it("keeps the secrets of an app that has data", async () => {
    const clearSecrets = jest.fn();
    const facade = fakeFacade({ getDbStatus: () => Promise.resolve(JSON.stringify("ok")) });

    await seedDB(facade, (descriptor) => String(descriptor), clearSecrets);

    expect(clearSecrets).not.toHaveBeenCalled();
  });
});
