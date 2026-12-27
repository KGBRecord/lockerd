declare module "*.css";

declare const NativeModules: {
  bridge: { call(name: string, data: unknown, done: (result: unknown) => void): void };
};

