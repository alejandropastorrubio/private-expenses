// Lets Node run the app's modules, which import each other without the .ts extension.
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (e) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context)
      throw e
    }
  },
})
