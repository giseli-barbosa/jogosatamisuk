// apps/server/src/plugins/index.ts
import { registry } from "../engine/PluginRegistry";
import { forca } from "./forca";
import { stop } from "./stop";
import { memoria } from "./memoria";

export function registerPlugins(): string[] {
  const plugins = [forca, stop, memoria];
  for (let i = 0; i < plugins.length; i += 1) {
    const plugin = plugins[i];
    if (!registry.get(plugin.slug)) registry.register(plugin);
  }
  return registry.list();
}

export default registerPlugins;