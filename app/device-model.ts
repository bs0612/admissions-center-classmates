type ModelSession = { prompt(input: string, options: { signal: AbortSignal }): Promise<string>; destroy(): void };
type BrowserModel = {
  availability(): Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  create(options: { signal: AbortSignal }): Promise<ModelSession>;
};

export async function promptOnDevice(input: string) {
  const model = (globalThis as typeof globalThis & { LanguageModel?: BrowserModel }).LanguageModel;
  if (!model) return "";
  const signal = AbortSignal.timeout(12_000);
  let session: ModelSession | undefined;
  try {
    if (await model.availability() !== "available") return "";
    session = await model.create({ signal });
    return (await session.prompt(input, { signal })).trim();
  } catch {
    return "";
  } finally {
    session?.destroy();
  }
}
