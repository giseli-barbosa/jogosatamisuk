// apps/server/src/engine/PluginRegistry.ts
import type { GamePlugin } from "./GamePlugin";

class PluginRegistry {
  private plugins = new Map<string, GamePlugin>();

  register(plugin: GamePlugin): void {
    if (!plugin || typeof plugin.slug !== "string" || plugin.slug.length === 0) {
      throw new Error("Plugin inválido: slug ausente");
    }
    if (this.plugins.has(plugin.slug)) {
      throw new Error("Plugin duplicado: " + plugin.slug);
    }
    this.plugins.set(plugin.slug, plugin);
  }

  get(slug: string): GamePlugin | undefined {
    return this.plugins.get(slug);
  }

  has(slug: string): boolean {
    return this.plugins.has(slug);
  }

  list(): string[] {
    return Array.from(this.plugins.keys());
  }

  all(): GamePlugin[] {
    return Array.from(this.plugins.values());
  }

  unregister(slug: string): boolean {
    return this.plugins.delete(slug);
  }

  clear(): void {
    this.plugins.clear();
  }
}

export const registry = new PluginRegistry();
export default registry;