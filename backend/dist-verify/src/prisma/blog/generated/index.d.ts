
/**
 * Client
**/

import * as runtime from './runtime/client.js';
import $Types = runtime.Types // general types
import $Public = runtime.Types.Public
import $Utils = runtime.Types.Utils
import $Extensions = runtime.Types.Extensions
import $Result = runtime.Types.Result

export type PrismaPromise<T> = $Public.PrismaPromise<T>


/**
 * Model BlogCategory
 * 
 */
export type BlogCategory = $Result.DefaultSelection<Prisma.$BlogCategoryPayload>
/**
 * Model BlogPost
 * 
 */
export type BlogPost = $Result.DefaultSelection<Prisma.$BlogPostPayload>
/**
 * Model BlogPostTranslation
 * 
 */
export type BlogPostTranslation = $Result.DefaultSelection<Prisma.$BlogPostTranslationPayload>
/**
 * Model BlogSlugRedirect
 * 
 */
export type BlogSlugRedirect = $Result.DefaultSelection<Prisma.$BlogSlugRedirectPayload>
/**
 * Model BlogAdSlot
 * 
 */
export type BlogAdSlot = $Result.DefaultSelection<Prisma.$BlogAdSlotPayload>
/**
 * Model BlogAdCreative
 * 
 */
export type BlogAdCreative = $Result.DefaultSelection<Prisma.$BlogAdCreativePayload>
/**
 * Model BlogPostDaily
 * 
 */
export type BlogPostDaily = $Result.DefaultSelection<Prisma.$BlogPostDailyPayload>
/**
 * Model BlogSiteDaily
 * 
 */
export type BlogSiteDaily = $Result.DefaultSelection<Prisma.$BlogSiteDailyPayload>
/**
 * Model BlogDimDaily
 * 
 */
export type BlogDimDaily = $Result.DefaultSelection<Prisma.$BlogDimDailyPayload>
/**
 * Model BlogAdDaily
 * 
 */
export type BlogAdDaily = $Result.DefaultSelection<Prisma.$BlogAdDailyPayload>

/**
 * Enums
 */
export namespace $Enums {
  export const BlogPostStatus: {
  draft: 'draft',
  scheduled: 'scheduled',
  published: 'published',
  archived: 'archived'
};

export type BlogPostStatus = (typeof BlogPostStatus)[keyof typeof BlogPostStatus]


export const BlogAdProvider: {
  off: 'off',
  adsense: 'adsense',
  direct: 'direct'
};

export type BlogAdProvider = (typeof BlogAdProvider)[keyof typeof BlogAdProvider]

}

export type BlogPostStatus = $Enums.BlogPostStatus

export const BlogPostStatus: typeof $Enums.BlogPostStatus

export type BlogAdProvider = $Enums.BlogAdProvider

export const BlogAdProvider: typeof $Enums.BlogAdProvider

/**
 * ##  Prisma Client ʲˢ
 *
 * Type-safe database client for TypeScript & Node.js
 * @example
 * ```
 * const prisma = new PrismaClient({
 *   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
 * })
 * // Fetch zero or more BlogCategories
 * const blogCategories = await prisma.blogCategory.findMany()
 * ```
 *
 *
 * Read more in our [docs](https://pris.ly/d/client).
 */
export class PrismaClient<
  ClientOptions extends Prisma.PrismaClientOptions = Prisma.PrismaClientOptions,
  const U = 'log' extends keyof ClientOptions ? ClientOptions['log'] extends Array<Prisma.LogLevel | Prisma.LogDefinition> ? Prisma.GetEvents<ClientOptions['log']> : never : never,
  ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs
> {
  [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['other'] }

    /**
   * ##  Prisma Client ʲˢ
   *
   * Type-safe database client for TypeScript & Node.js
   * @example
   * ```
   * const prisma = new PrismaClient({
   *   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
   * })
   * // Fetch zero or more BlogCategories
   * const blogCategories = await prisma.blogCategory.findMany()
   * ```
   *
   *
   * Read more in our [docs](https://pris.ly/d/client).
   */

  constructor(optionsArg ?: Prisma.Subset<ClientOptions, Prisma.PrismaClientOptions>);
  $on<V extends U>(eventType: V, callback: (event: V extends 'query' ? Prisma.QueryEvent : Prisma.LogEvent) => void): PrismaClient;

  /**
   * Connect with the database
   */
  $connect(): $Utils.JsPromise<void>;

  /**
   * Disconnect from the database
   */
  $disconnect(): $Utils.JsPromise<void>;

/**
   * Executes a prepared raw query and returns the number of affected rows.
   * @example
   * ```
   * const result = await prisma.$executeRaw`UPDATE User SET cool = ${true} WHERE email = ${'user@email.com'};`
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $executeRaw<T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: any[]): Prisma.PrismaPromise<number>;

  /**
   * Executes a raw query and returns the number of affected rows.
   * Susceptible to SQL injections, see documentation.
   * @example
   * ```
   * const result = await prisma.$executeRawUnsafe('UPDATE User SET cool = $1 WHERE email = $2 ;', true, 'user@email.com')
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $executeRawUnsafe<T = unknown>(query: string, ...values: any[]): Prisma.PrismaPromise<number>;

  /**
   * Performs a prepared raw query and returns the `SELECT` data.
   * @example
   * ```
   * const result = await prisma.$queryRaw`SELECT * FROM User WHERE id = ${1} OR email = ${'user@email.com'};`
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $queryRaw<T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: any[]): Prisma.PrismaPromise<T>;

  /**
   * Performs a raw query and returns the `SELECT` data.
   * Susceptible to SQL injections, see documentation.
   * @example
   * ```
   * const result = await prisma.$queryRawUnsafe('SELECT * FROM User WHERE id = $1 OR email = $2;', 1, 'user@email.com')
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $queryRawUnsafe<T = unknown>(query: string, ...values: any[]): Prisma.PrismaPromise<T>;


  /**
   * Allows the running of a sequence of read/write operations that are guaranteed to either succeed or fail as a whole.
   * @example
   * ```
   * const [george, bob, alice] = await prisma.$transaction([
   *   prisma.user.create({ data: { name: 'George' } }),
   *   prisma.user.create({ data: { name: 'Bob' } }),
   *   prisma.user.create({ data: { name: 'Alice' } }),
   * ])
   * ```
   * 
   * Read more in our [docs](https://www.prisma.io/docs/orm/prisma-client/queries/transactions).
   */
  $transaction<P extends Prisma.PrismaPromise<any>[]>(arg: [...P], options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): $Utils.JsPromise<runtime.Types.Utils.UnwrapTuple<P>>

  $transaction<R>(fn: (prisma: Omit<PrismaClient, runtime.ITXClientDenyList>) => $Utils.JsPromise<R>, options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): $Utils.JsPromise<R>

  $extends: $Extensions.ExtendsHook<"extends", Prisma.TypeMapCb<ClientOptions>, ExtArgs, $Utils.Call<Prisma.TypeMapCb<ClientOptions>, {
    extArgs: ExtArgs
  }>>

      /**
   * `prisma.blogCategory`: Exposes CRUD operations for the **BlogCategory** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogCategories
    * const blogCategories = await prisma.blogCategory.findMany()
    * ```
    */
  get blogCategory(): Prisma.BlogCategoryDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogPost`: Exposes CRUD operations for the **BlogPost** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogPosts
    * const blogPosts = await prisma.blogPost.findMany()
    * ```
    */
  get blogPost(): Prisma.BlogPostDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogPostTranslation`: Exposes CRUD operations for the **BlogPostTranslation** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogPostTranslations
    * const blogPostTranslations = await prisma.blogPostTranslation.findMany()
    * ```
    */
  get blogPostTranslation(): Prisma.BlogPostTranslationDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogSlugRedirect`: Exposes CRUD operations for the **BlogSlugRedirect** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogSlugRedirects
    * const blogSlugRedirects = await prisma.blogSlugRedirect.findMany()
    * ```
    */
  get blogSlugRedirect(): Prisma.BlogSlugRedirectDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogAdSlot`: Exposes CRUD operations for the **BlogAdSlot** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogAdSlots
    * const blogAdSlots = await prisma.blogAdSlot.findMany()
    * ```
    */
  get blogAdSlot(): Prisma.BlogAdSlotDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogAdCreative`: Exposes CRUD operations for the **BlogAdCreative** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogAdCreatives
    * const blogAdCreatives = await prisma.blogAdCreative.findMany()
    * ```
    */
  get blogAdCreative(): Prisma.BlogAdCreativeDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogPostDaily`: Exposes CRUD operations for the **BlogPostDaily** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogPostDailies
    * const blogPostDailies = await prisma.blogPostDaily.findMany()
    * ```
    */
  get blogPostDaily(): Prisma.BlogPostDailyDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogSiteDaily`: Exposes CRUD operations for the **BlogSiteDaily** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogSiteDailies
    * const blogSiteDailies = await prisma.blogSiteDaily.findMany()
    * ```
    */
  get blogSiteDaily(): Prisma.BlogSiteDailyDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogDimDaily`: Exposes CRUD operations for the **BlogDimDaily** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogDimDailies
    * const blogDimDailies = await prisma.blogDimDaily.findMany()
    * ```
    */
  get blogDimDaily(): Prisma.BlogDimDailyDelegate<ExtArgs, ClientOptions>;

  /**
   * `prisma.blogAdDaily`: Exposes CRUD operations for the **BlogAdDaily** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more BlogAdDailies
    * const blogAdDailies = await prisma.blogAdDaily.findMany()
    * ```
    */
  get blogAdDaily(): Prisma.BlogAdDailyDelegate<ExtArgs, ClientOptions>;
}

export namespace Prisma {
  export import DMMF = runtime.DMMF

  export type PrismaPromise<T> = $Public.PrismaPromise<T>

  /**
   * Validator
   */
  export import validator = runtime.Public.validator

  /**
   * Prisma Errors
   */
  export import PrismaClientKnownRequestError = runtime.PrismaClientKnownRequestError
  export import PrismaClientUnknownRequestError = runtime.PrismaClientUnknownRequestError
  export import PrismaClientRustPanicError = runtime.PrismaClientRustPanicError
  export import PrismaClientInitializationError = runtime.PrismaClientInitializationError
  export import PrismaClientValidationError = runtime.PrismaClientValidationError

  /**
   * Re-export of sql-template-tag
   */
  export import sql = runtime.sqltag
  export import empty = runtime.empty
  export import join = runtime.join
  export import raw = runtime.raw
  export import Sql = runtime.Sql



  /**
   * Decimal.js
   */
  export import Decimal = runtime.Decimal

  export type DecimalJsLike = runtime.DecimalJsLike

  /**
  * Extensions
  */
  export import Extension = $Extensions.UserArgs
  export import getExtensionContext = runtime.Extensions.getExtensionContext
  export import Args = $Public.Args
  export import Payload = $Public.Payload
  export import Result = $Public.Result
  export import Exact = $Public.Exact

  /**
   * Prisma Client JS version: 7.8.0
   * Query Engine version: 3c6e192761c0362d496ed980de936e2f3cebcd3a
   */
  export type PrismaVersion = {
    client: string
    engine: string
  }

  export const prismaVersion: PrismaVersion

  /**
   * Utility Types
   */


  export import Bytes = runtime.Bytes
  export import JsonObject = runtime.JsonObject
  export import JsonArray = runtime.JsonArray
  export import JsonValue = runtime.JsonValue
  export import InputJsonObject = runtime.InputJsonObject
  export import InputJsonArray = runtime.InputJsonArray
  export import InputJsonValue = runtime.InputJsonValue

  /**
   * Types of the values used to represent different kinds of `null` values when working with JSON fields.
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  namespace NullTypes {
    /**
    * Type of `Prisma.DbNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.DbNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class DbNull {
      private DbNull: never
      private constructor()
    }

    /**
    * Type of `Prisma.JsonNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.JsonNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class JsonNull {
      private JsonNull: never
      private constructor()
    }

    /**
    * Type of `Prisma.AnyNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.AnyNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class AnyNull {
      private AnyNull: never
      private constructor()
    }
  }

  /**
   * Helper for filtering JSON entries that have `null` on the database (empty on the db)
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const DbNull: NullTypes.DbNull

  /**
   * Helper for filtering JSON entries that have JSON `null` values (not empty on the db)
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const JsonNull: NullTypes.JsonNull

  /**
   * Helper for filtering JSON entries that are `Prisma.DbNull` or `Prisma.JsonNull`
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const AnyNull: NullTypes.AnyNull

  type SelectAndInclude = {
    select: any
    include: any
  }

  type SelectAndOmit = {
    select: any
    omit: any
  }

  /**
   * Get the type of the value, that the Promise holds.
   */
  export type PromiseType<T extends PromiseLike<any>> = T extends PromiseLike<infer U> ? U : T;

  /**
   * Get the return type of a function which returns a Promise.
   */
  export type PromiseReturnType<T extends (...args: any) => $Utils.JsPromise<any>> = PromiseType<ReturnType<T>>

  /**
   * From T, pick a set of properties whose keys are in the union K
   */
  type Prisma__Pick<T, K extends keyof T> = {
      [P in K]: T[P];
  };


  export type Enumerable<T> = T | Array<T>;

  export type RequiredKeys<T> = {
    [K in keyof T]-?: {} extends Prisma__Pick<T, K> ? never : K
  }[keyof T]

  export type TruthyKeys<T> = keyof {
    [K in keyof T as T[K] extends false | undefined | null ? never : K]: K
  }

  export type TrueKeys<T> = TruthyKeys<Prisma__Pick<T, RequiredKeys<T>>>

  /**
   * Subset
   * @desc From `T` pick properties that exist in `U`. Simple version of Intersection
   */
  export type Subset<T, U> = {
    [key in keyof T]: key extends keyof U ? T[key] : never;
  };

  /**
   * SelectSubset
   * @desc From `T` pick properties that exist in `U`. Simple version of Intersection.
   * Additionally, it validates, if both select and include are present. If the case, it errors.
   */
  export type SelectSubset<T, U> = {
    [key in keyof T]: key extends keyof U ? T[key] : never
  } &
    (T extends SelectAndInclude
      ? 'Please either choose `select` or `include`.'
      : T extends SelectAndOmit
        ? 'Please either choose `select` or `omit`.'
        : {})

  /**
   * Subset + Intersection
   * @desc From `T` pick properties that exist in `U` and intersect `K`
   */
  export type SubsetIntersection<T, U, K> = {
    [key in keyof T]: key extends keyof U ? T[key] : never
  } &
    K

  type Without<T, U> = { [P in Exclude<keyof T, keyof U>]?: never };

  /**
   * XOR is needed to have a real mutually exclusive union type
   * https://stackoverflow.com/questions/42123407/does-typescript-support-mutually-exclusive-types
   */
  type XOR<T, U> =
    T extends object ?
    U extends object ?
      (Without<T, U> & U) | (Without<U, T> & T)
    : U : T


  /**
   * Is T a Record?
   */
  type IsObject<T extends any> = T extends Array<any>
  ? False
  : T extends Date
  ? False
  : T extends Uint8Array
  ? False
  : T extends BigInt
  ? False
  : T extends object
  ? True
  : False


  /**
   * If it's T[], return T
   */
  export type UnEnumerate<T extends unknown> = T extends Array<infer U> ? U : T

  /**
   * From ts-toolbelt
   */

  type __Either<O extends object, K extends Key> = Omit<O, K> &
    {
      // Merge all but K
      [P in K]: Prisma__Pick<O, P & keyof O> // With K possibilities
    }[K]

  type EitherStrict<O extends object, K extends Key> = Strict<__Either<O, K>>

  type EitherLoose<O extends object, K extends Key> = ComputeRaw<__Either<O, K>>

  type _Either<
    O extends object,
    K extends Key,
    strict extends Boolean
  > = {
    1: EitherStrict<O, K>
    0: EitherLoose<O, K>
  }[strict]

  type Either<
    O extends object,
    K extends Key,
    strict extends Boolean = 1
  > = O extends unknown ? _Either<O, K, strict> : never

  export type Union = any

  type PatchUndefined<O extends object, O1 extends object> = {
    [K in keyof O]: O[K] extends undefined ? At<O1, K> : O[K]
  } & {}

  /** Helper Types for "Merge" **/
  export type IntersectOf<U extends Union> = (
    U extends unknown ? (k: U) => void : never
  ) extends (k: infer I) => void
    ? I
    : never

  export type Overwrite<O extends object, O1 extends object> = {
      [K in keyof O]: K extends keyof O1 ? O1[K] : O[K];
  } & {};

  type _Merge<U extends object> = IntersectOf<Overwrite<U, {
      [K in keyof U]-?: At<U, K>;
  }>>;

  type Key = string | number | symbol;
  type AtBasic<O extends object, K extends Key> = K extends keyof O ? O[K] : never;
  type AtStrict<O extends object, K extends Key> = O[K & keyof O];
  type AtLoose<O extends object, K extends Key> = O extends unknown ? AtStrict<O, K> : never;
  export type At<O extends object, K extends Key, strict extends Boolean = 1> = {
      1: AtStrict<O, K>;
      0: AtLoose<O, K>;
  }[strict];

  export type ComputeRaw<A extends any> = A extends Function ? A : {
    [K in keyof A]: A[K];
  } & {};

  export type OptionalFlat<O> = {
    [K in keyof O]?: O[K];
  } & {};

  type _Record<K extends keyof any, T> = {
    [P in K]: T;
  };

  // cause typescript not to expand types and preserve names
  type NoExpand<T> = T extends unknown ? T : never;

  // this type assumes the passed object is entirely optional
  type AtLeast<O extends object, K extends string> = NoExpand<
    O extends unknown
    ? | (K extends keyof O ? { [P in K]: O[P] } & O : O)
      | {[P in keyof O as P extends K ? P : never]-?: O[P]} & O
    : never>;

  type _Strict<U, _U = U> = U extends unknown ? U & OptionalFlat<_Record<Exclude<Keys<_U>, keyof U>, never>> : never;

  export type Strict<U extends object> = ComputeRaw<_Strict<U>>;
  /** End Helper Types for "Merge" **/

  export type Merge<U extends object> = ComputeRaw<_Merge<Strict<U>>>;

  /**
  A [[Boolean]]
  */
  export type Boolean = True | False

  // /**
  // 1
  // */
  export type True = 1

  /**
  0
  */
  export type False = 0

  export type Not<B extends Boolean> = {
    0: 1
    1: 0
  }[B]

  export type Extends<A1 extends any, A2 extends any> = [A1] extends [never]
    ? 0 // anything `never` is false
    : A1 extends A2
    ? 1
    : 0

  export type Has<U extends Union, U1 extends Union> = Not<
    Extends<Exclude<U1, U>, U1>
  >

  export type Or<B1 extends Boolean, B2 extends Boolean> = {
    0: {
      0: 0
      1: 1
    }
    1: {
      0: 1
      1: 1
    }
  }[B1][B2]

  export type Keys<U extends Union> = U extends unknown ? keyof U : never

  type Cast<A, B> = A extends B ? A : B;

  export const type: unique symbol;



  /**
   * Used by group by
   */

  export type GetScalarType<T, O> = O extends object ? {
    [P in keyof T]: P extends keyof O
      ? O[P]
      : never
  } : never

  type FieldPaths<
    T,
    U = Omit<T, '_avg' | '_sum' | '_count' | '_min' | '_max'>
  > = IsObject<T> extends True ? U : T

  type GetHavingFields<T> = {
    [K in keyof T]: Or<
      Or<Extends<'OR', K>, Extends<'AND', K>>,
      Extends<'NOT', K>
    > extends True
      ? // infer is only needed to not hit TS limit
        // based on the brilliant idea of Pierre-Antoine Mills
        // https://github.com/microsoft/TypeScript/issues/30188#issuecomment-478938437
        T[K] extends infer TK
        ? GetHavingFields<UnEnumerate<TK> extends object ? Merge<UnEnumerate<TK>> : never>
        : never
      : {} extends FieldPaths<T[K]>
      ? never
      : K
  }[keyof T]

  /**
   * Convert tuple to union
   */
  type _TupleToUnion<T> = T extends (infer E)[] ? E : never
  type TupleToUnion<K extends readonly any[]> = _TupleToUnion<K>
  type MaybeTupleToUnion<T> = T extends any[] ? TupleToUnion<T> : T

  /**
   * Like `Pick`, but additionally can also accept an array of keys
   */
  type PickEnumerable<T, K extends Enumerable<keyof T> | keyof T> = Prisma__Pick<T, MaybeTupleToUnion<K>>

  /**
   * Exclude all keys with underscores
   */
  type ExcludeUnderscoreKeys<T extends string> = T extends `_${string}` ? never : T


  export type FieldRef<Model, FieldType> = runtime.FieldRef<Model, FieldType>

  type FieldRefInputType<Model, FieldType> = Model extends never ? never : FieldRef<Model, FieldType>


  export const ModelName: {
    BlogCategory: 'BlogCategory',
    BlogPost: 'BlogPost',
    BlogPostTranslation: 'BlogPostTranslation',
    BlogSlugRedirect: 'BlogSlugRedirect',
    BlogAdSlot: 'BlogAdSlot',
    BlogAdCreative: 'BlogAdCreative',
    BlogPostDaily: 'BlogPostDaily',
    BlogSiteDaily: 'BlogSiteDaily',
    BlogDimDaily: 'BlogDimDaily',
    BlogAdDaily: 'BlogAdDaily'
  };

  export type ModelName = (typeof ModelName)[keyof typeof ModelName]



  interface TypeMapCb<ClientOptions = {}> extends $Utils.Fn<{extArgs: $Extensions.InternalArgs }, $Utils.Record<string, any>> {
    returns: Prisma.TypeMap<this['params']['extArgs'], ClientOptions extends { omit: infer OmitOptions } ? OmitOptions : {}>
  }

  export type TypeMap<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> = {
    globalOmitOptions: {
      omit: GlobalOmitOptions
    }
    meta: {
      modelProps: "blogCategory" | "blogPost" | "blogPostTranslation" | "blogSlugRedirect" | "blogAdSlot" | "blogAdCreative" | "blogPostDaily" | "blogSiteDaily" | "blogDimDaily" | "blogAdDaily"
      txIsolationLevel: Prisma.TransactionIsolationLevel
    }
    model: {
      BlogCategory: {
        payload: Prisma.$BlogCategoryPayload<ExtArgs>
        fields: Prisma.BlogCategoryFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogCategoryFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogCategoryFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          findFirst: {
            args: Prisma.BlogCategoryFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogCategoryFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          findMany: {
            args: Prisma.BlogCategoryFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>[]
          }
          create: {
            args: Prisma.BlogCategoryCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          createMany: {
            args: Prisma.BlogCategoryCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogCategoryDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          update: {
            args: Prisma.BlogCategoryUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          deleteMany: {
            args: Prisma.BlogCategoryDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogCategoryUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogCategoryUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogCategoryPayload>
          }
          aggregate: {
            args: Prisma.BlogCategoryAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogCategory>
          }
          groupBy: {
            args: Prisma.BlogCategoryGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogCategoryGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogCategoryCountArgs<ExtArgs>
            result: $Utils.Optional<BlogCategoryCountAggregateOutputType> | number
          }
        }
      }
      BlogPost: {
        payload: Prisma.$BlogPostPayload<ExtArgs>
        fields: Prisma.BlogPostFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogPostFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogPostFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          findFirst: {
            args: Prisma.BlogPostFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogPostFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          findMany: {
            args: Prisma.BlogPostFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>[]
          }
          create: {
            args: Prisma.BlogPostCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          createMany: {
            args: Prisma.BlogPostCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogPostDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          update: {
            args: Prisma.BlogPostUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          deleteMany: {
            args: Prisma.BlogPostDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogPostUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogPostUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostPayload>
          }
          aggregate: {
            args: Prisma.BlogPostAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogPost>
          }
          groupBy: {
            args: Prisma.BlogPostGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogPostGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogPostCountArgs<ExtArgs>
            result: $Utils.Optional<BlogPostCountAggregateOutputType> | number
          }
        }
      }
      BlogPostTranslation: {
        payload: Prisma.$BlogPostTranslationPayload<ExtArgs>
        fields: Prisma.BlogPostTranslationFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogPostTranslationFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogPostTranslationFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          findFirst: {
            args: Prisma.BlogPostTranslationFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogPostTranslationFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          findMany: {
            args: Prisma.BlogPostTranslationFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>[]
          }
          create: {
            args: Prisma.BlogPostTranslationCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          createMany: {
            args: Prisma.BlogPostTranslationCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogPostTranslationDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          update: {
            args: Prisma.BlogPostTranslationUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          deleteMany: {
            args: Prisma.BlogPostTranslationDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogPostTranslationUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogPostTranslationUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostTranslationPayload>
          }
          aggregate: {
            args: Prisma.BlogPostTranslationAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogPostTranslation>
          }
          groupBy: {
            args: Prisma.BlogPostTranslationGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogPostTranslationGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogPostTranslationCountArgs<ExtArgs>
            result: $Utils.Optional<BlogPostTranslationCountAggregateOutputType> | number
          }
        }
      }
      BlogSlugRedirect: {
        payload: Prisma.$BlogSlugRedirectPayload<ExtArgs>
        fields: Prisma.BlogSlugRedirectFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogSlugRedirectFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogSlugRedirectFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          findFirst: {
            args: Prisma.BlogSlugRedirectFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogSlugRedirectFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          findMany: {
            args: Prisma.BlogSlugRedirectFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>[]
          }
          create: {
            args: Prisma.BlogSlugRedirectCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          createMany: {
            args: Prisma.BlogSlugRedirectCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogSlugRedirectDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          update: {
            args: Prisma.BlogSlugRedirectUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          deleteMany: {
            args: Prisma.BlogSlugRedirectDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogSlugRedirectUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogSlugRedirectUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSlugRedirectPayload>
          }
          aggregate: {
            args: Prisma.BlogSlugRedirectAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogSlugRedirect>
          }
          groupBy: {
            args: Prisma.BlogSlugRedirectGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogSlugRedirectGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogSlugRedirectCountArgs<ExtArgs>
            result: $Utils.Optional<BlogSlugRedirectCountAggregateOutputType> | number
          }
        }
      }
      BlogAdSlot: {
        payload: Prisma.$BlogAdSlotPayload<ExtArgs>
        fields: Prisma.BlogAdSlotFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogAdSlotFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogAdSlotFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          findFirst: {
            args: Prisma.BlogAdSlotFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogAdSlotFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          findMany: {
            args: Prisma.BlogAdSlotFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>[]
          }
          create: {
            args: Prisma.BlogAdSlotCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          createMany: {
            args: Prisma.BlogAdSlotCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogAdSlotDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          update: {
            args: Prisma.BlogAdSlotUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          deleteMany: {
            args: Prisma.BlogAdSlotDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogAdSlotUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogAdSlotUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdSlotPayload>
          }
          aggregate: {
            args: Prisma.BlogAdSlotAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogAdSlot>
          }
          groupBy: {
            args: Prisma.BlogAdSlotGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogAdSlotGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogAdSlotCountArgs<ExtArgs>
            result: $Utils.Optional<BlogAdSlotCountAggregateOutputType> | number
          }
        }
      }
      BlogAdCreative: {
        payload: Prisma.$BlogAdCreativePayload<ExtArgs>
        fields: Prisma.BlogAdCreativeFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogAdCreativeFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogAdCreativeFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          findFirst: {
            args: Prisma.BlogAdCreativeFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogAdCreativeFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          findMany: {
            args: Prisma.BlogAdCreativeFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>[]
          }
          create: {
            args: Prisma.BlogAdCreativeCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          createMany: {
            args: Prisma.BlogAdCreativeCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogAdCreativeDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          update: {
            args: Prisma.BlogAdCreativeUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          deleteMany: {
            args: Prisma.BlogAdCreativeDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogAdCreativeUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogAdCreativeUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdCreativePayload>
          }
          aggregate: {
            args: Prisma.BlogAdCreativeAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogAdCreative>
          }
          groupBy: {
            args: Prisma.BlogAdCreativeGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogAdCreativeGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogAdCreativeCountArgs<ExtArgs>
            result: $Utils.Optional<BlogAdCreativeCountAggregateOutputType> | number
          }
        }
      }
      BlogPostDaily: {
        payload: Prisma.$BlogPostDailyPayload<ExtArgs>
        fields: Prisma.BlogPostDailyFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogPostDailyFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogPostDailyFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          findFirst: {
            args: Prisma.BlogPostDailyFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogPostDailyFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          findMany: {
            args: Prisma.BlogPostDailyFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>[]
          }
          create: {
            args: Prisma.BlogPostDailyCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          createMany: {
            args: Prisma.BlogPostDailyCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogPostDailyDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          update: {
            args: Prisma.BlogPostDailyUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          deleteMany: {
            args: Prisma.BlogPostDailyDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogPostDailyUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogPostDailyUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogPostDailyPayload>
          }
          aggregate: {
            args: Prisma.BlogPostDailyAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogPostDaily>
          }
          groupBy: {
            args: Prisma.BlogPostDailyGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogPostDailyGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogPostDailyCountArgs<ExtArgs>
            result: $Utils.Optional<BlogPostDailyCountAggregateOutputType> | number
          }
        }
      }
      BlogSiteDaily: {
        payload: Prisma.$BlogSiteDailyPayload<ExtArgs>
        fields: Prisma.BlogSiteDailyFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogSiteDailyFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogSiteDailyFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          findFirst: {
            args: Prisma.BlogSiteDailyFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogSiteDailyFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          findMany: {
            args: Prisma.BlogSiteDailyFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>[]
          }
          create: {
            args: Prisma.BlogSiteDailyCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          createMany: {
            args: Prisma.BlogSiteDailyCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogSiteDailyDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          update: {
            args: Prisma.BlogSiteDailyUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          deleteMany: {
            args: Prisma.BlogSiteDailyDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogSiteDailyUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogSiteDailyUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogSiteDailyPayload>
          }
          aggregate: {
            args: Prisma.BlogSiteDailyAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogSiteDaily>
          }
          groupBy: {
            args: Prisma.BlogSiteDailyGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogSiteDailyGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogSiteDailyCountArgs<ExtArgs>
            result: $Utils.Optional<BlogSiteDailyCountAggregateOutputType> | number
          }
        }
      }
      BlogDimDaily: {
        payload: Prisma.$BlogDimDailyPayload<ExtArgs>
        fields: Prisma.BlogDimDailyFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogDimDailyFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogDimDailyFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          findFirst: {
            args: Prisma.BlogDimDailyFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogDimDailyFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          findMany: {
            args: Prisma.BlogDimDailyFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>[]
          }
          create: {
            args: Prisma.BlogDimDailyCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          createMany: {
            args: Prisma.BlogDimDailyCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogDimDailyDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          update: {
            args: Prisma.BlogDimDailyUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          deleteMany: {
            args: Prisma.BlogDimDailyDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogDimDailyUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogDimDailyUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogDimDailyPayload>
          }
          aggregate: {
            args: Prisma.BlogDimDailyAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogDimDaily>
          }
          groupBy: {
            args: Prisma.BlogDimDailyGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogDimDailyGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogDimDailyCountArgs<ExtArgs>
            result: $Utils.Optional<BlogDimDailyCountAggregateOutputType> | number
          }
        }
      }
      BlogAdDaily: {
        payload: Prisma.$BlogAdDailyPayload<ExtArgs>
        fields: Prisma.BlogAdDailyFieldRefs
        operations: {
          findUnique: {
            args: Prisma.BlogAdDailyFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.BlogAdDailyFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          findFirst: {
            args: Prisma.BlogAdDailyFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.BlogAdDailyFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          findMany: {
            args: Prisma.BlogAdDailyFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>[]
          }
          create: {
            args: Prisma.BlogAdDailyCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          createMany: {
            args: Prisma.BlogAdDailyCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          delete: {
            args: Prisma.BlogAdDailyDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          update: {
            args: Prisma.BlogAdDailyUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          deleteMany: {
            args: Prisma.BlogAdDailyDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.BlogAdDailyUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          upsert: {
            args: Prisma.BlogAdDailyUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$BlogAdDailyPayload>
          }
          aggregate: {
            args: Prisma.BlogAdDailyAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateBlogAdDaily>
          }
          groupBy: {
            args: Prisma.BlogAdDailyGroupByArgs<ExtArgs>
            result: $Utils.Optional<BlogAdDailyGroupByOutputType>[]
          }
          count: {
            args: Prisma.BlogAdDailyCountArgs<ExtArgs>
            result: $Utils.Optional<BlogAdDailyCountAggregateOutputType> | number
          }
        }
      }
    }
  } & {
    other: {
      payload: any
      operations: {
        $executeRaw: {
          args: [query: TemplateStringsArray | Prisma.Sql, ...values: any[]],
          result: any
        }
        $executeRawUnsafe: {
          args: [query: string, ...values: any[]],
          result: any
        }
        $queryRaw: {
          args: [query: TemplateStringsArray | Prisma.Sql, ...values: any[]],
          result: any
        }
        $queryRawUnsafe: {
          args: [query: string, ...values: any[]],
          result: any
        }
      }
    }
  }
  export const defineExtension: $Extensions.ExtendsHook<"define", Prisma.TypeMapCb, $Extensions.DefaultArgs>
  export type DefaultPrismaClient = PrismaClient
  export type ErrorFormat = 'pretty' | 'colorless' | 'minimal'
  export interface PrismaClientOptions {
    /**
     * @default "colorless"
     */
    errorFormat?: ErrorFormat
    /**
     * @example
     * ```
     * // Shorthand for `emit: 'stdout'`
     * log: ['query', 'info', 'warn', 'error']
     * 
     * // Emit as events only
     * log: [
     *   { emit: 'event', level: 'query' },
     *   { emit: 'event', level: 'info' },
     *   { emit: 'event', level: 'warn' }
     *   { emit: 'event', level: 'error' }
     * ]
     * 
     * / Emit as events and log to stdout
     * og: [
     *  { emit: 'stdout', level: 'query' },
     *  { emit: 'stdout', level: 'info' },
     *  { emit: 'stdout', level: 'warn' }
     *  { emit: 'stdout', level: 'error' }
     * 
     * ```
     * Read more in our [docs](https://pris.ly/d/logging).
     */
    log?: (LogLevel | LogDefinition)[]
    /**
     * The default values for transactionOptions
     * maxWait ?= 2000
     * timeout ?= 5000
     */
    transactionOptions?: {
      maxWait?: number
      timeout?: number
      isolationLevel?: Prisma.TransactionIsolationLevel
    }
    /**
     * Instance of a Driver Adapter, e.g., like one provided by `@prisma/adapter-planetscale`
     */
    adapter?: runtime.SqlDriverAdapterFactory
    /**
     * Prisma Accelerate URL allowing the client to connect through Accelerate instead of a direct database.
     */
    accelerateUrl?: string
    /**
     * Global configuration for omitting model fields by default.
     * 
     * @example
     * ```
     * const prisma = new PrismaClient({
     *   omit: {
     *     user: {
     *       password: true
     *     }
     *   }
     * })
     * ```
     */
    omit?: Prisma.GlobalOmitConfig
    /**
     * SQL commenter plugins that add metadata to SQL queries as comments.
     * Comments follow the sqlcommenter format: https://google.github.io/sqlcommenter/
     * 
     * @example
     * ```
     * const prisma = new PrismaClient({
     *   adapter,
     *   comments: [
     *     traceContext(),
     *     queryInsights(),
     *   ],
     * })
     * ```
     */
    comments?: runtime.SqlCommenterPlugin[]
  }
  export type GlobalOmitConfig = {
    blogCategory?: BlogCategoryOmit
    blogPost?: BlogPostOmit
    blogPostTranslation?: BlogPostTranslationOmit
    blogSlugRedirect?: BlogSlugRedirectOmit
    blogAdSlot?: BlogAdSlotOmit
    blogAdCreative?: BlogAdCreativeOmit
    blogPostDaily?: BlogPostDailyOmit
    blogSiteDaily?: BlogSiteDailyOmit
    blogDimDaily?: BlogDimDailyOmit
    blogAdDaily?: BlogAdDailyOmit
  }

  /* Types for Logging */
  export type LogLevel = 'info' | 'query' | 'warn' | 'error'
  export type LogDefinition = {
    level: LogLevel
    emit: 'stdout' | 'event'
  }

  export type CheckIsLogLevel<T> = T extends LogLevel ? T : never;

  export type GetLogType<T> = CheckIsLogLevel<
    T extends LogDefinition ? T['level'] : T
  >;

  export type GetEvents<T extends any[]> = T extends Array<LogLevel | LogDefinition>
    ? GetLogType<T[number]>
    : never;

  export type QueryEvent = {
    timestamp: Date
    query: string
    params: string
    duration: number
    target: string
  }

  export type LogEvent = {
    timestamp: Date
    message: string
    target: string
  }
  /* End Types for Logging */


  export type PrismaAction =
    | 'findUnique'
    | 'findUniqueOrThrow'
    | 'findMany'
    | 'findFirst'
    | 'findFirstOrThrow'
    | 'create'
    | 'createMany'
    | 'createManyAndReturn'
    | 'update'
    | 'updateMany'
    | 'updateManyAndReturn'
    | 'upsert'
    | 'delete'
    | 'deleteMany'
    | 'executeRaw'
    | 'queryRaw'
    | 'aggregate'
    | 'count'
    | 'runCommandRaw'
    | 'findRaw'
    | 'groupBy'

  // tested in getLogLevel.test.ts
  export function getLogLevel(log: Array<LogLevel | LogDefinition>): LogLevel | undefined;

  /**
   * `PrismaClient` proxy available in interactive transactions.
   */
  export type TransactionClient = Omit<Prisma.DefaultPrismaClient, runtime.ITXClientDenyList>

  export type Datasource = {
    url?: string
  }

  /**
   * Count Types
   */


  /**
   * Count Type BlogCategoryCountOutputType
   */

  export type BlogCategoryCountOutputType = {
    posts: number
  }

  export type BlogCategoryCountOutputTypeSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    posts?: boolean | BlogCategoryCountOutputTypeCountPostsArgs
  }

  // Custom InputTypes
  /**
   * BlogCategoryCountOutputType without action
   */
  export type BlogCategoryCountOutputTypeDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategoryCountOutputType
     */
    select?: BlogCategoryCountOutputTypeSelect<ExtArgs> | null
  }

  /**
   * BlogCategoryCountOutputType without action
   */
  export type BlogCategoryCountOutputTypeCountPostsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogPostWhereInput
  }


  /**
   * Count Type BlogPostCountOutputType
   */

  export type BlogPostCountOutputType = {
    translations: number
    redirects: number
  }

  export type BlogPostCountOutputTypeSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    translations?: boolean | BlogPostCountOutputTypeCountTranslationsArgs
    redirects?: boolean | BlogPostCountOutputTypeCountRedirectsArgs
  }

  // Custom InputTypes
  /**
   * BlogPostCountOutputType without action
   */
  export type BlogPostCountOutputTypeDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostCountOutputType
     */
    select?: BlogPostCountOutputTypeSelect<ExtArgs> | null
  }

  /**
   * BlogPostCountOutputType without action
   */
  export type BlogPostCountOutputTypeCountTranslationsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogPostTranslationWhereInput
  }

  /**
   * BlogPostCountOutputType without action
   */
  export type BlogPostCountOutputTypeCountRedirectsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogSlugRedirectWhereInput
  }


  /**
   * Count Type BlogAdSlotCountOutputType
   */

  export type BlogAdSlotCountOutputType = {
    creatives: number
  }

  export type BlogAdSlotCountOutputTypeSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    creatives?: boolean | BlogAdSlotCountOutputTypeCountCreativesArgs
  }

  // Custom InputTypes
  /**
   * BlogAdSlotCountOutputType without action
   */
  export type BlogAdSlotCountOutputTypeDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlotCountOutputType
     */
    select?: BlogAdSlotCountOutputTypeSelect<ExtArgs> | null
  }

  /**
   * BlogAdSlotCountOutputType without action
   */
  export type BlogAdSlotCountOutputTypeCountCreativesArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogAdCreativeWhereInput
  }


  /**
   * Models
   */

  /**
   * Model BlogCategory
   */

  export type AggregateBlogCategory = {
    _count: BlogCategoryCountAggregateOutputType | null
    _avg: BlogCategoryAvgAggregateOutputType | null
    _sum: BlogCategorySumAggregateOutputType | null
    _min: BlogCategoryMinAggregateOutputType | null
    _max: BlogCategoryMaxAggregateOutputType | null
  }

  export type BlogCategoryAvgAggregateOutputType = {
    id: number | null
    sortOrder: number | null
    postsCount: number | null
  }

  export type BlogCategorySumAggregateOutputType = {
    id: number | null
    sortOrder: number | null
    postsCount: number | null
  }

  export type BlogCategoryMinAggregateOutputType = {
    id: number | null
    slug: string | null
    nameEn: string | null
    nameAr: string | null
    descriptionEn: string | null
    descriptionAr: string | null
    sortOrder: number | null
    postsCount: number | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogCategoryMaxAggregateOutputType = {
    id: number | null
    slug: string | null
    nameEn: string | null
    nameAr: string | null
    descriptionEn: string | null
    descriptionAr: string | null
    sortOrder: number | null
    postsCount: number | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogCategoryCountAggregateOutputType = {
    id: number
    slug: number
    nameEn: number
    nameAr: number
    descriptionEn: number
    descriptionAr: number
    sortOrder: number
    postsCount: number
    createdAt: number
    updatedAt: number
    deletedAt: number
    _all: number
  }


  export type BlogCategoryAvgAggregateInputType = {
    id?: true
    sortOrder?: true
    postsCount?: true
  }

  export type BlogCategorySumAggregateInputType = {
    id?: true
    sortOrder?: true
    postsCount?: true
  }

  export type BlogCategoryMinAggregateInputType = {
    id?: true
    slug?: true
    nameEn?: true
    nameAr?: true
    descriptionEn?: true
    descriptionAr?: true
    sortOrder?: true
    postsCount?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogCategoryMaxAggregateInputType = {
    id?: true
    slug?: true
    nameEn?: true
    nameAr?: true
    descriptionEn?: true
    descriptionAr?: true
    sortOrder?: true
    postsCount?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogCategoryCountAggregateInputType = {
    id?: true
    slug?: true
    nameEn?: true
    nameAr?: true
    descriptionEn?: true
    descriptionAr?: true
    sortOrder?: true
    postsCount?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
    _all?: true
  }

  export type BlogCategoryAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogCategory to aggregate.
     */
    where?: BlogCategoryWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogCategories to fetch.
     */
    orderBy?: BlogCategoryOrderByWithRelationInput | BlogCategoryOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogCategoryWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogCategories from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogCategories.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogCategories
    **/
    _count?: true | BlogCategoryCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogCategoryAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogCategorySumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogCategoryMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogCategoryMaxAggregateInputType
  }

  export type GetBlogCategoryAggregateType<T extends BlogCategoryAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogCategory]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogCategory[P]>
      : GetScalarType<T[P], AggregateBlogCategory[P]>
  }




  export type BlogCategoryGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogCategoryWhereInput
    orderBy?: BlogCategoryOrderByWithAggregationInput | BlogCategoryOrderByWithAggregationInput[]
    by: BlogCategoryScalarFieldEnum[] | BlogCategoryScalarFieldEnum
    having?: BlogCategoryScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogCategoryCountAggregateInputType | true
    _avg?: BlogCategoryAvgAggregateInputType
    _sum?: BlogCategorySumAggregateInputType
    _min?: BlogCategoryMinAggregateInputType
    _max?: BlogCategoryMaxAggregateInputType
  }

  export type BlogCategoryGroupByOutputType = {
    id: number
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn: string | null
    descriptionAr: string | null
    sortOrder: number
    postsCount: number
    createdAt: Date
    updatedAt: Date
    deletedAt: Date | null
    _count: BlogCategoryCountAggregateOutputType | null
    _avg: BlogCategoryAvgAggregateOutputType | null
    _sum: BlogCategorySumAggregateOutputType | null
    _min: BlogCategoryMinAggregateOutputType | null
    _max: BlogCategoryMaxAggregateOutputType | null
  }

  type GetBlogCategoryGroupByPayload<T extends BlogCategoryGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogCategoryGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogCategoryGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogCategoryGroupByOutputType[P]>
            : GetScalarType<T[P], BlogCategoryGroupByOutputType[P]>
        }
      >
    >


  export type BlogCategorySelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    slug?: boolean
    nameEn?: boolean
    nameAr?: boolean
    descriptionEn?: boolean
    descriptionAr?: boolean
    sortOrder?: boolean
    postsCount?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
    posts?: boolean | BlogCategory$postsArgs<ExtArgs>
    _count?: boolean | BlogCategoryCountOutputTypeDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogCategory"]>



  export type BlogCategorySelectScalar = {
    id?: boolean
    slug?: boolean
    nameEn?: boolean
    nameAr?: boolean
    descriptionEn?: boolean
    descriptionAr?: boolean
    sortOrder?: boolean
    postsCount?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
  }

  export type BlogCategoryOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "slug" | "nameEn" | "nameAr" | "descriptionEn" | "descriptionAr" | "sortOrder" | "postsCount" | "createdAt" | "updatedAt" | "deletedAt", ExtArgs["result"]["blogCategory"]>
  export type BlogCategoryInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    posts?: boolean | BlogCategory$postsArgs<ExtArgs>
    _count?: boolean | BlogCategoryCountOutputTypeDefaultArgs<ExtArgs>
  }

  export type $BlogCategoryPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogCategory"
    objects: {
      posts: Prisma.$BlogPostPayload<ExtArgs>[]
    }
    scalars: $Extensions.GetPayloadResult<{
      id: number
      slug: string
      nameEn: string
      nameAr: string
      descriptionEn: string | null
      descriptionAr: string | null
      sortOrder: number
      postsCount: number
      createdAt: Date
      updatedAt: Date
      deletedAt: Date | null
    }, ExtArgs["result"]["blogCategory"]>
    composites: {}
  }

  type BlogCategoryGetPayload<S extends boolean | null | undefined | BlogCategoryDefaultArgs> = $Result.GetResult<Prisma.$BlogCategoryPayload, S>

  type BlogCategoryCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogCategoryFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogCategoryCountAggregateInputType | true
    }

  export interface BlogCategoryDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogCategory'], meta: { name: 'BlogCategory' } }
    /**
     * Find zero or one BlogCategory that matches the filter.
     * @param {BlogCategoryFindUniqueArgs} args - Arguments to find a BlogCategory
     * @example
     * // Get one BlogCategory
     * const blogCategory = await prisma.blogCategory.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogCategoryFindUniqueArgs>(args: SelectSubset<T, BlogCategoryFindUniqueArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogCategory that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogCategoryFindUniqueOrThrowArgs} args - Arguments to find a BlogCategory
     * @example
     * // Get one BlogCategory
     * const blogCategory = await prisma.blogCategory.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogCategoryFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogCategoryFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogCategory that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryFindFirstArgs} args - Arguments to find a BlogCategory
     * @example
     * // Get one BlogCategory
     * const blogCategory = await prisma.blogCategory.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogCategoryFindFirstArgs>(args?: SelectSubset<T, BlogCategoryFindFirstArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogCategory that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryFindFirstOrThrowArgs} args - Arguments to find a BlogCategory
     * @example
     * // Get one BlogCategory
     * const blogCategory = await prisma.blogCategory.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogCategoryFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogCategoryFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogCategories that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogCategories
     * const blogCategories = await prisma.blogCategory.findMany()
     * 
     * // Get first 10 BlogCategories
     * const blogCategories = await prisma.blogCategory.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const blogCategoryWithIdOnly = await prisma.blogCategory.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends BlogCategoryFindManyArgs>(args?: SelectSubset<T, BlogCategoryFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogCategory.
     * @param {BlogCategoryCreateArgs} args - Arguments to create a BlogCategory.
     * @example
     * // Create one BlogCategory
     * const BlogCategory = await prisma.blogCategory.create({
     *   data: {
     *     // ... data to create a BlogCategory
     *   }
     * })
     * 
     */
    create<T extends BlogCategoryCreateArgs>(args: SelectSubset<T, BlogCategoryCreateArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogCategories.
     * @param {BlogCategoryCreateManyArgs} args - Arguments to create many BlogCategories.
     * @example
     * // Create many BlogCategories
     * const blogCategory = await prisma.blogCategory.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogCategoryCreateManyArgs>(args?: SelectSubset<T, BlogCategoryCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogCategory.
     * @param {BlogCategoryDeleteArgs} args - Arguments to delete one BlogCategory.
     * @example
     * // Delete one BlogCategory
     * const BlogCategory = await prisma.blogCategory.delete({
     *   where: {
     *     // ... filter to delete one BlogCategory
     *   }
     * })
     * 
     */
    delete<T extends BlogCategoryDeleteArgs>(args: SelectSubset<T, BlogCategoryDeleteArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogCategory.
     * @param {BlogCategoryUpdateArgs} args - Arguments to update one BlogCategory.
     * @example
     * // Update one BlogCategory
     * const blogCategory = await prisma.blogCategory.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogCategoryUpdateArgs>(args: SelectSubset<T, BlogCategoryUpdateArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogCategories.
     * @param {BlogCategoryDeleteManyArgs} args - Arguments to filter BlogCategories to delete.
     * @example
     * // Delete a few BlogCategories
     * const { count } = await prisma.blogCategory.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogCategoryDeleteManyArgs>(args?: SelectSubset<T, BlogCategoryDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogCategories.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogCategories
     * const blogCategory = await prisma.blogCategory.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogCategoryUpdateManyArgs>(args: SelectSubset<T, BlogCategoryUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogCategory.
     * @param {BlogCategoryUpsertArgs} args - Arguments to update or create a BlogCategory.
     * @example
     * // Update or create a BlogCategory
     * const blogCategory = await prisma.blogCategory.upsert({
     *   create: {
     *     // ... data to create a BlogCategory
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogCategory we want to update
     *   }
     * })
     */
    upsert<T extends BlogCategoryUpsertArgs>(args: SelectSubset<T, BlogCategoryUpsertArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogCategories.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryCountArgs} args - Arguments to filter BlogCategories to count.
     * @example
     * // Count the number of BlogCategories
     * const count = await prisma.blogCategory.count({
     *   where: {
     *     // ... the filter for the BlogCategories we want to count
     *   }
     * })
    **/
    count<T extends BlogCategoryCountArgs>(
      args?: Subset<T, BlogCategoryCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogCategoryCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogCategory.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogCategoryAggregateArgs>(args: Subset<T, BlogCategoryAggregateArgs>): Prisma.PrismaPromise<GetBlogCategoryAggregateType<T>>

    /**
     * Group by BlogCategory.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogCategoryGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogCategoryGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogCategoryGroupByArgs['orderBy'] }
        : { orderBy?: BlogCategoryGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogCategoryGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogCategoryGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogCategory model
   */
  readonly fields: BlogCategoryFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogCategory.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogCategoryClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    posts<T extends BlogCategory$postsArgs<ExtArgs> = {}>(args?: Subset<T, BlogCategory$postsArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findMany", GlobalOmitOptions> | Null>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogCategory model
   */
  interface BlogCategoryFieldRefs {
    readonly id: FieldRef<"BlogCategory", 'Int'>
    readonly slug: FieldRef<"BlogCategory", 'String'>
    readonly nameEn: FieldRef<"BlogCategory", 'String'>
    readonly nameAr: FieldRef<"BlogCategory", 'String'>
    readonly descriptionEn: FieldRef<"BlogCategory", 'String'>
    readonly descriptionAr: FieldRef<"BlogCategory", 'String'>
    readonly sortOrder: FieldRef<"BlogCategory", 'Int'>
    readonly postsCount: FieldRef<"BlogCategory", 'Int'>
    readonly createdAt: FieldRef<"BlogCategory", 'DateTime'>
    readonly updatedAt: FieldRef<"BlogCategory", 'DateTime'>
    readonly deletedAt: FieldRef<"BlogCategory", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogCategory findUnique
   */
  export type BlogCategoryFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter, which BlogCategory to fetch.
     */
    where: BlogCategoryWhereUniqueInput
  }

  /**
   * BlogCategory findUniqueOrThrow
   */
  export type BlogCategoryFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter, which BlogCategory to fetch.
     */
    where: BlogCategoryWhereUniqueInput
  }

  /**
   * BlogCategory findFirst
   */
  export type BlogCategoryFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter, which BlogCategory to fetch.
     */
    where?: BlogCategoryWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogCategories to fetch.
     */
    orderBy?: BlogCategoryOrderByWithRelationInput | BlogCategoryOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogCategories.
     */
    cursor?: BlogCategoryWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogCategories from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogCategories.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogCategories.
     */
    distinct?: BlogCategoryScalarFieldEnum | BlogCategoryScalarFieldEnum[]
  }

  /**
   * BlogCategory findFirstOrThrow
   */
  export type BlogCategoryFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter, which BlogCategory to fetch.
     */
    where?: BlogCategoryWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogCategories to fetch.
     */
    orderBy?: BlogCategoryOrderByWithRelationInput | BlogCategoryOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogCategories.
     */
    cursor?: BlogCategoryWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogCategories from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogCategories.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogCategories.
     */
    distinct?: BlogCategoryScalarFieldEnum | BlogCategoryScalarFieldEnum[]
  }

  /**
   * BlogCategory findMany
   */
  export type BlogCategoryFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter, which BlogCategories to fetch.
     */
    where?: BlogCategoryWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogCategories to fetch.
     */
    orderBy?: BlogCategoryOrderByWithRelationInput | BlogCategoryOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogCategories.
     */
    cursor?: BlogCategoryWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogCategories from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogCategories.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogCategories.
     */
    distinct?: BlogCategoryScalarFieldEnum | BlogCategoryScalarFieldEnum[]
  }

  /**
   * BlogCategory create
   */
  export type BlogCategoryCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogCategory.
     */
    data: XOR<BlogCategoryCreateInput, BlogCategoryUncheckedCreateInput>
  }

  /**
   * BlogCategory createMany
   */
  export type BlogCategoryCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogCategories.
     */
    data: BlogCategoryCreateManyInput | BlogCategoryCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogCategory update
   */
  export type BlogCategoryUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogCategory.
     */
    data: XOR<BlogCategoryUpdateInput, BlogCategoryUncheckedUpdateInput>
    /**
     * Choose, which BlogCategory to update.
     */
    where: BlogCategoryWhereUniqueInput
  }

  /**
   * BlogCategory updateMany
   */
  export type BlogCategoryUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogCategories.
     */
    data: XOR<BlogCategoryUpdateManyMutationInput, BlogCategoryUncheckedUpdateManyInput>
    /**
     * Filter which BlogCategories to update
     */
    where?: BlogCategoryWhereInput
    /**
     * Limit how many BlogCategories to update.
     */
    limit?: number
  }

  /**
   * BlogCategory upsert
   */
  export type BlogCategoryUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogCategory to update in case it exists.
     */
    where: BlogCategoryWhereUniqueInput
    /**
     * In case the BlogCategory found by the `where` argument doesn't exist, create a new BlogCategory with this data.
     */
    create: XOR<BlogCategoryCreateInput, BlogCategoryUncheckedCreateInput>
    /**
     * In case the BlogCategory was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogCategoryUpdateInput, BlogCategoryUncheckedUpdateInput>
  }

  /**
   * BlogCategory delete
   */
  export type BlogCategoryDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    /**
     * Filter which BlogCategory to delete.
     */
    where: BlogCategoryWhereUniqueInput
  }

  /**
   * BlogCategory deleteMany
   */
  export type BlogCategoryDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogCategories to delete
     */
    where?: BlogCategoryWhereInput
    /**
     * Limit how many BlogCategories to delete.
     */
    limit?: number
  }

  /**
   * BlogCategory.posts
   */
  export type BlogCategory$postsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    where?: BlogPostWhereInput
    orderBy?: BlogPostOrderByWithRelationInput | BlogPostOrderByWithRelationInput[]
    cursor?: BlogPostWhereUniqueInput
    take?: number
    skip?: number
    distinct?: BlogPostScalarFieldEnum | BlogPostScalarFieldEnum[]
  }

  /**
   * BlogCategory without action
   */
  export type BlogCategoryDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
  }


  /**
   * Model BlogPost
   */

  export type AggregateBlogPost = {
    _count: BlogPostCountAggregateOutputType | null
    _avg: BlogPostAvgAggregateOutputType | null
    _sum: BlogPostSumAggregateOutputType | null
    _min: BlogPostMinAggregateOutputType | null
    _max: BlogPostMaxAggregateOutputType | null
  }

  export type BlogPostAvgAggregateOutputType = {
    id: number | null
    categoryId: number | null
    coverWidth: number | null
    coverHeight: number | null
    authorUserId: number | null
    version: number | null
    viewsTotal: number | null
    createdBy: number | null
    updatedBy: number | null
  }

  export type BlogPostSumAggregateOutputType = {
    id: bigint | null
    categoryId: number | null
    coverWidth: number | null
    coverHeight: number | null
    authorUserId: bigint | null
    version: number | null
    viewsTotal: bigint | null
    createdBy: bigint | null
    updatedBy: bigint | null
  }

  export type BlogPostMinAggregateOutputType = {
    id: bigint | null
    categoryId: number | null
    status: $Enums.BlogPostStatus | null
    featured: boolean | null
    coverUrl: string | null
    coverWidth: number | null
    coverHeight: number | null
    authorUserId: bigint | null
    authorName: string | null
    publishedAt: Date | null
    version: number | null
    viewsTotal: bigint | null
    createdBy: bigint | null
    updatedBy: bigint | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogPostMaxAggregateOutputType = {
    id: bigint | null
    categoryId: number | null
    status: $Enums.BlogPostStatus | null
    featured: boolean | null
    coverUrl: string | null
    coverWidth: number | null
    coverHeight: number | null
    authorUserId: bigint | null
    authorName: string | null
    publishedAt: Date | null
    version: number | null
    viewsTotal: bigint | null
    createdBy: bigint | null
    updatedBy: bigint | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogPostCountAggregateOutputType = {
    id: number
    categoryId: number
    status: number
    featured: number
    coverUrl: number
    coverWidth: number
    coverHeight: number
    authorUserId: number
    authorName: number
    publishedAt: number
    version: number
    viewsTotal: number
    createdBy: number
    updatedBy: number
    createdAt: number
    updatedAt: number
    deletedAt: number
    _all: number
  }


  export type BlogPostAvgAggregateInputType = {
    id?: true
    categoryId?: true
    coverWidth?: true
    coverHeight?: true
    authorUserId?: true
    version?: true
    viewsTotal?: true
    createdBy?: true
    updatedBy?: true
  }

  export type BlogPostSumAggregateInputType = {
    id?: true
    categoryId?: true
    coverWidth?: true
    coverHeight?: true
    authorUserId?: true
    version?: true
    viewsTotal?: true
    createdBy?: true
    updatedBy?: true
  }

  export type BlogPostMinAggregateInputType = {
    id?: true
    categoryId?: true
    status?: true
    featured?: true
    coverUrl?: true
    coverWidth?: true
    coverHeight?: true
    authorUserId?: true
    authorName?: true
    publishedAt?: true
    version?: true
    viewsTotal?: true
    createdBy?: true
    updatedBy?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogPostMaxAggregateInputType = {
    id?: true
    categoryId?: true
    status?: true
    featured?: true
    coverUrl?: true
    coverWidth?: true
    coverHeight?: true
    authorUserId?: true
    authorName?: true
    publishedAt?: true
    version?: true
    viewsTotal?: true
    createdBy?: true
    updatedBy?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogPostCountAggregateInputType = {
    id?: true
    categoryId?: true
    status?: true
    featured?: true
    coverUrl?: true
    coverWidth?: true
    coverHeight?: true
    authorUserId?: true
    authorName?: true
    publishedAt?: true
    version?: true
    viewsTotal?: true
    createdBy?: true
    updatedBy?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
    _all?: true
  }

  export type BlogPostAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPost to aggregate.
     */
    where?: BlogPostWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPosts to fetch.
     */
    orderBy?: BlogPostOrderByWithRelationInput | BlogPostOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogPostWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPosts from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPosts.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogPosts
    **/
    _count?: true | BlogPostCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogPostAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogPostSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogPostMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogPostMaxAggregateInputType
  }

  export type GetBlogPostAggregateType<T extends BlogPostAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogPost]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogPost[P]>
      : GetScalarType<T[P], AggregateBlogPost[P]>
  }




  export type BlogPostGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogPostWhereInput
    orderBy?: BlogPostOrderByWithAggregationInput | BlogPostOrderByWithAggregationInput[]
    by: BlogPostScalarFieldEnum[] | BlogPostScalarFieldEnum
    having?: BlogPostScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogPostCountAggregateInputType | true
    _avg?: BlogPostAvgAggregateInputType
    _sum?: BlogPostSumAggregateInputType
    _min?: BlogPostMinAggregateInputType
    _max?: BlogPostMaxAggregateInputType
  }

  export type BlogPostGroupByOutputType = {
    id: bigint
    categoryId: number | null
    status: $Enums.BlogPostStatus
    featured: boolean
    coverUrl: string | null
    coverWidth: number | null
    coverHeight: number | null
    authorUserId: bigint
    authorName: string
    publishedAt: Date | null
    version: number
    viewsTotal: bigint
    createdBy: bigint
    updatedBy: bigint
    createdAt: Date
    updatedAt: Date
    deletedAt: Date | null
    _count: BlogPostCountAggregateOutputType | null
    _avg: BlogPostAvgAggregateOutputType | null
    _sum: BlogPostSumAggregateOutputType | null
    _min: BlogPostMinAggregateOutputType | null
    _max: BlogPostMaxAggregateOutputType | null
  }

  type GetBlogPostGroupByPayload<T extends BlogPostGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogPostGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogPostGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogPostGroupByOutputType[P]>
            : GetScalarType<T[P], BlogPostGroupByOutputType[P]>
        }
      >
    >


  export type BlogPostSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    categoryId?: boolean
    status?: boolean
    featured?: boolean
    coverUrl?: boolean
    coverWidth?: boolean
    coverHeight?: boolean
    authorUserId?: boolean
    authorName?: boolean
    publishedAt?: boolean
    version?: boolean
    viewsTotal?: boolean
    createdBy?: boolean
    updatedBy?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
    category?: boolean | BlogPost$categoryArgs<ExtArgs>
    translations?: boolean | BlogPost$translationsArgs<ExtArgs>
    redirects?: boolean | BlogPost$redirectsArgs<ExtArgs>
    _count?: boolean | BlogPostCountOutputTypeDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogPost"]>



  export type BlogPostSelectScalar = {
    id?: boolean
    categoryId?: boolean
    status?: boolean
    featured?: boolean
    coverUrl?: boolean
    coverWidth?: boolean
    coverHeight?: boolean
    authorUserId?: boolean
    authorName?: boolean
    publishedAt?: boolean
    version?: boolean
    viewsTotal?: boolean
    createdBy?: boolean
    updatedBy?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
  }

  export type BlogPostOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "categoryId" | "status" | "featured" | "coverUrl" | "coverWidth" | "coverHeight" | "authorUserId" | "authorName" | "publishedAt" | "version" | "viewsTotal" | "createdBy" | "updatedBy" | "createdAt" | "updatedAt" | "deletedAt", ExtArgs["result"]["blogPost"]>
  export type BlogPostInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    category?: boolean | BlogPost$categoryArgs<ExtArgs>
    translations?: boolean | BlogPost$translationsArgs<ExtArgs>
    redirects?: boolean | BlogPost$redirectsArgs<ExtArgs>
    _count?: boolean | BlogPostCountOutputTypeDefaultArgs<ExtArgs>
  }

  export type $BlogPostPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogPost"
    objects: {
      category: Prisma.$BlogCategoryPayload<ExtArgs> | null
      translations: Prisma.$BlogPostTranslationPayload<ExtArgs>[]
      redirects: Prisma.$BlogSlugRedirectPayload<ExtArgs>[]
    }
    scalars: $Extensions.GetPayloadResult<{
      id: bigint
      categoryId: number | null
      status: $Enums.BlogPostStatus
      featured: boolean
      coverUrl: string | null
      coverWidth: number | null
      coverHeight: number | null
      authorUserId: bigint
      authorName: string
      publishedAt: Date | null
      version: number
      viewsTotal: bigint
      createdBy: bigint
      updatedBy: bigint
      createdAt: Date
      updatedAt: Date
      deletedAt: Date | null
    }, ExtArgs["result"]["blogPost"]>
    composites: {}
  }

  type BlogPostGetPayload<S extends boolean | null | undefined | BlogPostDefaultArgs> = $Result.GetResult<Prisma.$BlogPostPayload, S>

  type BlogPostCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogPostFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogPostCountAggregateInputType | true
    }

  export interface BlogPostDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogPost'], meta: { name: 'BlogPost' } }
    /**
     * Find zero or one BlogPost that matches the filter.
     * @param {BlogPostFindUniqueArgs} args - Arguments to find a BlogPost
     * @example
     * // Get one BlogPost
     * const blogPost = await prisma.blogPost.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogPostFindUniqueArgs>(args: SelectSubset<T, BlogPostFindUniqueArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogPost that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogPostFindUniqueOrThrowArgs} args - Arguments to find a BlogPost
     * @example
     * // Get one BlogPost
     * const blogPost = await prisma.blogPost.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogPostFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogPostFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPost that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostFindFirstArgs} args - Arguments to find a BlogPost
     * @example
     * // Get one BlogPost
     * const blogPost = await prisma.blogPost.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogPostFindFirstArgs>(args?: SelectSubset<T, BlogPostFindFirstArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPost that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostFindFirstOrThrowArgs} args - Arguments to find a BlogPost
     * @example
     * // Get one BlogPost
     * const blogPost = await prisma.blogPost.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogPostFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogPostFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogPosts that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogPosts
     * const blogPosts = await prisma.blogPost.findMany()
     * 
     * // Get first 10 BlogPosts
     * const blogPosts = await prisma.blogPost.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const blogPostWithIdOnly = await prisma.blogPost.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends BlogPostFindManyArgs>(args?: SelectSubset<T, BlogPostFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogPost.
     * @param {BlogPostCreateArgs} args - Arguments to create a BlogPost.
     * @example
     * // Create one BlogPost
     * const BlogPost = await prisma.blogPost.create({
     *   data: {
     *     // ... data to create a BlogPost
     *   }
     * })
     * 
     */
    create<T extends BlogPostCreateArgs>(args: SelectSubset<T, BlogPostCreateArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogPosts.
     * @param {BlogPostCreateManyArgs} args - Arguments to create many BlogPosts.
     * @example
     * // Create many BlogPosts
     * const blogPost = await prisma.blogPost.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogPostCreateManyArgs>(args?: SelectSubset<T, BlogPostCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogPost.
     * @param {BlogPostDeleteArgs} args - Arguments to delete one BlogPost.
     * @example
     * // Delete one BlogPost
     * const BlogPost = await prisma.blogPost.delete({
     *   where: {
     *     // ... filter to delete one BlogPost
     *   }
     * })
     * 
     */
    delete<T extends BlogPostDeleteArgs>(args: SelectSubset<T, BlogPostDeleteArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogPost.
     * @param {BlogPostUpdateArgs} args - Arguments to update one BlogPost.
     * @example
     * // Update one BlogPost
     * const blogPost = await prisma.blogPost.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogPostUpdateArgs>(args: SelectSubset<T, BlogPostUpdateArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogPosts.
     * @param {BlogPostDeleteManyArgs} args - Arguments to filter BlogPosts to delete.
     * @example
     * // Delete a few BlogPosts
     * const { count } = await prisma.blogPost.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogPostDeleteManyArgs>(args?: SelectSubset<T, BlogPostDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogPosts.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogPosts
     * const blogPost = await prisma.blogPost.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogPostUpdateManyArgs>(args: SelectSubset<T, BlogPostUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogPost.
     * @param {BlogPostUpsertArgs} args - Arguments to update or create a BlogPost.
     * @example
     * // Update or create a BlogPost
     * const blogPost = await prisma.blogPost.upsert({
     *   create: {
     *     // ... data to create a BlogPost
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogPost we want to update
     *   }
     * })
     */
    upsert<T extends BlogPostUpsertArgs>(args: SelectSubset<T, BlogPostUpsertArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogPosts.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostCountArgs} args - Arguments to filter BlogPosts to count.
     * @example
     * // Count the number of BlogPosts
     * const count = await prisma.blogPost.count({
     *   where: {
     *     // ... the filter for the BlogPosts we want to count
     *   }
     * })
    **/
    count<T extends BlogPostCountArgs>(
      args?: Subset<T, BlogPostCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogPostCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogPost.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogPostAggregateArgs>(args: Subset<T, BlogPostAggregateArgs>): Prisma.PrismaPromise<GetBlogPostAggregateType<T>>

    /**
     * Group by BlogPost.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogPostGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogPostGroupByArgs['orderBy'] }
        : { orderBy?: BlogPostGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogPostGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogPostGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogPost model
   */
  readonly fields: BlogPostFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogPost.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogPostClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    category<T extends BlogPost$categoryArgs<ExtArgs> = {}>(args?: Subset<T, BlogPost$categoryArgs<ExtArgs>>): Prisma__BlogCategoryClient<$Result.GetResult<Prisma.$BlogCategoryPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>
    translations<T extends BlogPost$translationsArgs<ExtArgs> = {}>(args?: Subset<T, BlogPost$translationsArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findMany", GlobalOmitOptions> | Null>
    redirects<T extends BlogPost$redirectsArgs<ExtArgs> = {}>(args?: Subset<T, BlogPost$redirectsArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findMany", GlobalOmitOptions> | Null>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogPost model
   */
  interface BlogPostFieldRefs {
    readonly id: FieldRef<"BlogPost", 'BigInt'>
    readonly categoryId: FieldRef<"BlogPost", 'Int'>
    readonly status: FieldRef<"BlogPost", 'BlogPostStatus'>
    readonly featured: FieldRef<"BlogPost", 'Boolean'>
    readonly coverUrl: FieldRef<"BlogPost", 'String'>
    readonly coverWidth: FieldRef<"BlogPost", 'Int'>
    readonly coverHeight: FieldRef<"BlogPost", 'Int'>
    readonly authorUserId: FieldRef<"BlogPost", 'BigInt'>
    readonly authorName: FieldRef<"BlogPost", 'String'>
    readonly publishedAt: FieldRef<"BlogPost", 'DateTime'>
    readonly version: FieldRef<"BlogPost", 'Int'>
    readonly viewsTotal: FieldRef<"BlogPost", 'BigInt'>
    readonly createdBy: FieldRef<"BlogPost", 'BigInt'>
    readonly updatedBy: FieldRef<"BlogPost", 'BigInt'>
    readonly createdAt: FieldRef<"BlogPost", 'DateTime'>
    readonly updatedAt: FieldRef<"BlogPost", 'DateTime'>
    readonly deletedAt: FieldRef<"BlogPost", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogPost findUnique
   */
  export type BlogPostFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter, which BlogPost to fetch.
     */
    where: BlogPostWhereUniqueInput
  }

  /**
   * BlogPost findUniqueOrThrow
   */
  export type BlogPostFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter, which BlogPost to fetch.
     */
    where: BlogPostWhereUniqueInput
  }

  /**
   * BlogPost findFirst
   */
  export type BlogPostFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter, which BlogPost to fetch.
     */
    where?: BlogPostWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPosts to fetch.
     */
    orderBy?: BlogPostOrderByWithRelationInput | BlogPostOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPosts.
     */
    cursor?: BlogPostWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPosts from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPosts.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPosts.
     */
    distinct?: BlogPostScalarFieldEnum | BlogPostScalarFieldEnum[]
  }

  /**
   * BlogPost findFirstOrThrow
   */
  export type BlogPostFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter, which BlogPost to fetch.
     */
    where?: BlogPostWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPosts to fetch.
     */
    orderBy?: BlogPostOrderByWithRelationInput | BlogPostOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPosts.
     */
    cursor?: BlogPostWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPosts from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPosts.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPosts.
     */
    distinct?: BlogPostScalarFieldEnum | BlogPostScalarFieldEnum[]
  }

  /**
   * BlogPost findMany
   */
  export type BlogPostFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter, which BlogPosts to fetch.
     */
    where?: BlogPostWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPosts to fetch.
     */
    orderBy?: BlogPostOrderByWithRelationInput | BlogPostOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogPosts.
     */
    cursor?: BlogPostWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPosts from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPosts.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPosts.
     */
    distinct?: BlogPostScalarFieldEnum | BlogPostScalarFieldEnum[]
  }

  /**
   * BlogPost create
   */
  export type BlogPostCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogPost.
     */
    data: XOR<BlogPostCreateInput, BlogPostUncheckedCreateInput>
  }

  /**
   * BlogPost createMany
   */
  export type BlogPostCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogPosts.
     */
    data: BlogPostCreateManyInput | BlogPostCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogPost update
   */
  export type BlogPostUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogPost.
     */
    data: XOR<BlogPostUpdateInput, BlogPostUncheckedUpdateInput>
    /**
     * Choose, which BlogPost to update.
     */
    where: BlogPostWhereUniqueInput
  }

  /**
   * BlogPost updateMany
   */
  export type BlogPostUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogPosts.
     */
    data: XOR<BlogPostUpdateManyMutationInput, BlogPostUncheckedUpdateManyInput>
    /**
     * Filter which BlogPosts to update
     */
    where?: BlogPostWhereInput
    /**
     * Limit how many BlogPosts to update.
     */
    limit?: number
  }

  /**
   * BlogPost upsert
   */
  export type BlogPostUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogPost to update in case it exists.
     */
    where: BlogPostWhereUniqueInput
    /**
     * In case the BlogPost found by the `where` argument doesn't exist, create a new BlogPost with this data.
     */
    create: XOR<BlogPostCreateInput, BlogPostUncheckedCreateInput>
    /**
     * In case the BlogPost was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogPostUpdateInput, BlogPostUncheckedUpdateInput>
  }

  /**
   * BlogPost delete
   */
  export type BlogPostDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
    /**
     * Filter which BlogPost to delete.
     */
    where: BlogPostWhereUniqueInput
  }

  /**
   * BlogPost deleteMany
   */
  export type BlogPostDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPosts to delete
     */
    where?: BlogPostWhereInput
    /**
     * Limit how many BlogPosts to delete.
     */
    limit?: number
  }

  /**
   * BlogPost.category
   */
  export type BlogPost$categoryArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogCategory
     */
    select?: BlogCategorySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogCategory
     */
    omit?: BlogCategoryOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogCategoryInclude<ExtArgs> | null
    where?: BlogCategoryWhereInput
  }

  /**
   * BlogPost.translations
   */
  export type BlogPost$translationsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    where?: BlogPostTranslationWhereInput
    orderBy?: BlogPostTranslationOrderByWithRelationInput | BlogPostTranslationOrderByWithRelationInput[]
    cursor?: BlogPostTranslationWhereUniqueInput
    take?: number
    skip?: number
    distinct?: BlogPostTranslationScalarFieldEnum | BlogPostTranslationScalarFieldEnum[]
  }

  /**
   * BlogPost.redirects
   */
  export type BlogPost$redirectsArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    where?: BlogSlugRedirectWhereInput
    orderBy?: BlogSlugRedirectOrderByWithRelationInput | BlogSlugRedirectOrderByWithRelationInput[]
    cursor?: BlogSlugRedirectWhereUniqueInput
    take?: number
    skip?: number
    distinct?: BlogSlugRedirectScalarFieldEnum | BlogSlugRedirectScalarFieldEnum[]
  }

  /**
   * BlogPost without action
   */
  export type BlogPostDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPost
     */
    select?: BlogPostSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPost
     */
    omit?: BlogPostOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostInclude<ExtArgs> | null
  }


  /**
   * Model BlogPostTranslation
   */

  export type AggregateBlogPostTranslation = {
    _count: BlogPostTranslationCountAggregateOutputType | null
    _avg: BlogPostTranslationAvgAggregateOutputType | null
    _sum: BlogPostTranslationSumAggregateOutputType | null
    _min: BlogPostTranslationMinAggregateOutputType | null
    _max: BlogPostTranslationMaxAggregateOutputType | null
  }

  export type BlogPostTranslationAvgAggregateOutputType = {
    id: number | null
    postId: number | null
    wordCount: number | null
    readingMinutes: number | null
    categoryId: number | null
  }

  export type BlogPostTranslationSumAggregateOutputType = {
    id: bigint | null
    postId: bigint | null
    wordCount: number | null
    readingMinutes: number | null
    categoryId: number | null
  }

  export type BlogPostTranslationMinAggregateOutputType = {
    id: bigint | null
    postId: bigint | null
    locale: string | null
    slug: string | null
    title: string | null
    excerpt: string | null
    metaTitle: string | null
    metaDescription: string | null
    coverAlt: string | null
    contentJson: string | null
    contentHtml: string | null
    faqJson: string | null
    tocJson: string | null
    wordCount: number | null
    readingMinutes: number | null
    status: $Enums.BlogPostStatus | null
    publishedAt: Date | null
    categoryId: number | null
    updatedAt: Date | null
  }

  export type BlogPostTranslationMaxAggregateOutputType = {
    id: bigint | null
    postId: bigint | null
    locale: string | null
    slug: string | null
    title: string | null
    excerpt: string | null
    metaTitle: string | null
    metaDescription: string | null
    coverAlt: string | null
    contentJson: string | null
    contentHtml: string | null
    faqJson: string | null
    tocJson: string | null
    wordCount: number | null
    readingMinutes: number | null
    status: $Enums.BlogPostStatus | null
    publishedAt: Date | null
    categoryId: number | null
    updatedAt: Date | null
  }

  export type BlogPostTranslationCountAggregateOutputType = {
    id: number
    postId: number
    locale: number
    slug: number
    title: number
    excerpt: number
    metaTitle: number
    metaDescription: number
    coverAlt: number
    contentJson: number
    contentHtml: number
    faqJson: number
    tocJson: number
    wordCount: number
    readingMinutes: number
    status: number
    publishedAt: number
    categoryId: number
    updatedAt: number
    _all: number
  }


  export type BlogPostTranslationAvgAggregateInputType = {
    id?: true
    postId?: true
    wordCount?: true
    readingMinutes?: true
    categoryId?: true
  }

  export type BlogPostTranslationSumAggregateInputType = {
    id?: true
    postId?: true
    wordCount?: true
    readingMinutes?: true
    categoryId?: true
  }

  export type BlogPostTranslationMinAggregateInputType = {
    id?: true
    postId?: true
    locale?: true
    slug?: true
    title?: true
    excerpt?: true
    metaTitle?: true
    metaDescription?: true
    coverAlt?: true
    contentJson?: true
    contentHtml?: true
    faqJson?: true
    tocJson?: true
    wordCount?: true
    readingMinutes?: true
    status?: true
    publishedAt?: true
    categoryId?: true
    updatedAt?: true
  }

  export type BlogPostTranslationMaxAggregateInputType = {
    id?: true
    postId?: true
    locale?: true
    slug?: true
    title?: true
    excerpt?: true
    metaTitle?: true
    metaDescription?: true
    coverAlt?: true
    contentJson?: true
    contentHtml?: true
    faqJson?: true
    tocJson?: true
    wordCount?: true
    readingMinutes?: true
    status?: true
    publishedAt?: true
    categoryId?: true
    updatedAt?: true
  }

  export type BlogPostTranslationCountAggregateInputType = {
    id?: true
    postId?: true
    locale?: true
    slug?: true
    title?: true
    excerpt?: true
    metaTitle?: true
    metaDescription?: true
    coverAlt?: true
    contentJson?: true
    contentHtml?: true
    faqJson?: true
    tocJson?: true
    wordCount?: true
    readingMinutes?: true
    status?: true
    publishedAt?: true
    categoryId?: true
    updatedAt?: true
    _all?: true
  }

  export type BlogPostTranslationAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPostTranslation to aggregate.
     */
    where?: BlogPostTranslationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostTranslations to fetch.
     */
    orderBy?: BlogPostTranslationOrderByWithRelationInput | BlogPostTranslationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogPostTranslationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostTranslations from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostTranslations.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogPostTranslations
    **/
    _count?: true | BlogPostTranslationCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogPostTranslationAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogPostTranslationSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogPostTranslationMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogPostTranslationMaxAggregateInputType
  }

  export type GetBlogPostTranslationAggregateType<T extends BlogPostTranslationAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogPostTranslation]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogPostTranslation[P]>
      : GetScalarType<T[P], AggregateBlogPostTranslation[P]>
  }




  export type BlogPostTranslationGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogPostTranslationWhereInput
    orderBy?: BlogPostTranslationOrderByWithAggregationInput | BlogPostTranslationOrderByWithAggregationInput[]
    by: BlogPostTranslationScalarFieldEnum[] | BlogPostTranslationScalarFieldEnum
    having?: BlogPostTranslationScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogPostTranslationCountAggregateInputType | true
    _avg?: BlogPostTranslationAvgAggregateInputType
    _sum?: BlogPostTranslationSumAggregateInputType
    _min?: BlogPostTranslationMinAggregateInputType
    _max?: BlogPostTranslationMaxAggregateInputType
  }

  export type BlogPostTranslationGroupByOutputType = {
    id: bigint
    postId: bigint
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle: string | null
    metaDescription: string | null
    coverAlt: string | null
    contentJson: string
    contentHtml: string
    faqJson: string | null
    tocJson: string | null
    wordCount: number
    readingMinutes: number
    status: $Enums.BlogPostStatus
    publishedAt: Date | null
    categoryId: number | null
    updatedAt: Date
    _count: BlogPostTranslationCountAggregateOutputType | null
    _avg: BlogPostTranslationAvgAggregateOutputType | null
    _sum: BlogPostTranslationSumAggregateOutputType | null
    _min: BlogPostTranslationMinAggregateOutputType | null
    _max: BlogPostTranslationMaxAggregateOutputType | null
  }

  type GetBlogPostTranslationGroupByPayload<T extends BlogPostTranslationGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogPostTranslationGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogPostTranslationGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogPostTranslationGroupByOutputType[P]>
            : GetScalarType<T[P], BlogPostTranslationGroupByOutputType[P]>
        }
      >
    >


  export type BlogPostTranslationSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    postId?: boolean
    locale?: boolean
    slug?: boolean
    title?: boolean
    excerpt?: boolean
    metaTitle?: boolean
    metaDescription?: boolean
    coverAlt?: boolean
    contentJson?: boolean
    contentHtml?: boolean
    faqJson?: boolean
    tocJson?: boolean
    wordCount?: boolean
    readingMinutes?: boolean
    status?: boolean
    publishedAt?: boolean
    categoryId?: boolean
    updatedAt?: boolean
    post?: boolean | BlogPostDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogPostTranslation"]>



  export type BlogPostTranslationSelectScalar = {
    id?: boolean
    postId?: boolean
    locale?: boolean
    slug?: boolean
    title?: boolean
    excerpt?: boolean
    metaTitle?: boolean
    metaDescription?: boolean
    coverAlt?: boolean
    contentJson?: boolean
    contentHtml?: boolean
    faqJson?: boolean
    tocJson?: boolean
    wordCount?: boolean
    readingMinutes?: boolean
    status?: boolean
    publishedAt?: boolean
    categoryId?: boolean
    updatedAt?: boolean
  }

  export type BlogPostTranslationOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "postId" | "locale" | "slug" | "title" | "excerpt" | "metaTitle" | "metaDescription" | "coverAlt" | "contentJson" | "contentHtml" | "faqJson" | "tocJson" | "wordCount" | "readingMinutes" | "status" | "publishedAt" | "categoryId" | "updatedAt", ExtArgs["result"]["blogPostTranslation"]>
  export type BlogPostTranslationInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    post?: boolean | BlogPostDefaultArgs<ExtArgs>
  }

  export type $BlogPostTranslationPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogPostTranslation"
    objects: {
      post: Prisma.$BlogPostPayload<ExtArgs>
    }
    scalars: $Extensions.GetPayloadResult<{
      id: bigint
      postId: bigint
      locale: string
      slug: string
      title: string
      excerpt: string
      metaTitle: string | null
      metaDescription: string | null
      coverAlt: string | null
      contentJson: string
      contentHtml: string
      faqJson: string | null
      tocJson: string | null
      wordCount: number
      readingMinutes: number
      status: $Enums.BlogPostStatus
      publishedAt: Date | null
      categoryId: number | null
      updatedAt: Date
    }, ExtArgs["result"]["blogPostTranslation"]>
    composites: {}
  }

  type BlogPostTranslationGetPayload<S extends boolean | null | undefined | BlogPostTranslationDefaultArgs> = $Result.GetResult<Prisma.$BlogPostTranslationPayload, S>

  type BlogPostTranslationCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogPostTranslationFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogPostTranslationCountAggregateInputType | true
    }

  export interface BlogPostTranslationDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogPostTranslation'], meta: { name: 'BlogPostTranslation' } }
    /**
     * Find zero or one BlogPostTranslation that matches the filter.
     * @param {BlogPostTranslationFindUniqueArgs} args - Arguments to find a BlogPostTranslation
     * @example
     * // Get one BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogPostTranslationFindUniqueArgs>(args: SelectSubset<T, BlogPostTranslationFindUniqueArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogPostTranslation that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogPostTranslationFindUniqueOrThrowArgs} args - Arguments to find a BlogPostTranslation
     * @example
     * // Get one BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogPostTranslationFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogPostTranslationFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPostTranslation that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationFindFirstArgs} args - Arguments to find a BlogPostTranslation
     * @example
     * // Get one BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogPostTranslationFindFirstArgs>(args?: SelectSubset<T, BlogPostTranslationFindFirstArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPostTranslation that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationFindFirstOrThrowArgs} args - Arguments to find a BlogPostTranslation
     * @example
     * // Get one BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogPostTranslationFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogPostTranslationFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogPostTranslations that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogPostTranslations
     * const blogPostTranslations = await prisma.blogPostTranslation.findMany()
     * 
     * // Get first 10 BlogPostTranslations
     * const blogPostTranslations = await prisma.blogPostTranslation.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const blogPostTranslationWithIdOnly = await prisma.blogPostTranslation.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends BlogPostTranslationFindManyArgs>(args?: SelectSubset<T, BlogPostTranslationFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogPostTranslation.
     * @param {BlogPostTranslationCreateArgs} args - Arguments to create a BlogPostTranslation.
     * @example
     * // Create one BlogPostTranslation
     * const BlogPostTranslation = await prisma.blogPostTranslation.create({
     *   data: {
     *     // ... data to create a BlogPostTranslation
     *   }
     * })
     * 
     */
    create<T extends BlogPostTranslationCreateArgs>(args: SelectSubset<T, BlogPostTranslationCreateArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogPostTranslations.
     * @param {BlogPostTranslationCreateManyArgs} args - Arguments to create many BlogPostTranslations.
     * @example
     * // Create many BlogPostTranslations
     * const blogPostTranslation = await prisma.blogPostTranslation.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogPostTranslationCreateManyArgs>(args?: SelectSubset<T, BlogPostTranslationCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogPostTranslation.
     * @param {BlogPostTranslationDeleteArgs} args - Arguments to delete one BlogPostTranslation.
     * @example
     * // Delete one BlogPostTranslation
     * const BlogPostTranslation = await prisma.blogPostTranslation.delete({
     *   where: {
     *     // ... filter to delete one BlogPostTranslation
     *   }
     * })
     * 
     */
    delete<T extends BlogPostTranslationDeleteArgs>(args: SelectSubset<T, BlogPostTranslationDeleteArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogPostTranslation.
     * @param {BlogPostTranslationUpdateArgs} args - Arguments to update one BlogPostTranslation.
     * @example
     * // Update one BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogPostTranslationUpdateArgs>(args: SelectSubset<T, BlogPostTranslationUpdateArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogPostTranslations.
     * @param {BlogPostTranslationDeleteManyArgs} args - Arguments to filter BlogPostTranslations to delete.
     * @example
     * // Delete a few BlogPostTranslations
     * const { count } = await prisma.blogPostTranslation.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogPostTranslationDeleteManyArgs>(args?: SelectSubset<T, BlogPostTranslationDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogPostTranslations.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogPostTranslations
     * const blogPostTranslation = await prisma.blogPostTranslation.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogPostTranslationUpdateManyArgs>(args: SelectSubset<T, BlogPostTranslationUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogPostTranslation.
     * @param {BlogPostTranslationUpsertArgs} args - Arguments to update or create a BlogPostTranslation.
     * @example
     * // Update or create a BlogPostTranslation
     * const blogPostTranslation = await prisma.blogPostTranslation.upsert({
     *   create: {
     *     // ... data to create a BlogPostTranslation
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogPostTranslation we want to update
     *   }
     * })
     */
    upsert<T extends BlogPostTranslationUpsertArgs>(args: SelectSubset<T, BlogPostTranslationUpsertArgs<ExtArgs>>): Prisma__BlogPostTranslationClient<$Result.GetResult<Prisma.$BlogPostTranslationPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogPostTranslations.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationCountArgs} args - Arguments to filter BlogPostTranslations to count.
     * @example
     * // Count the number of BlogPostTranslations
     * const count = await prisma.blogPostTranslation.count({
     *   where: {
     *     // ... the filter for the BlogPostTranslations we want to count
     *   }
     * })
    **/
    count<T extends BlogPostTranslationCountArgs>(
      args?: Subset<T, BlogPostTranslationCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogPostTranslationCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogPostTranslation.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogPostTranslationAggregateArgs>(args: Subset<T, BlogPostTranslationAggregateArgs>): Prisma.PrismaPromise<GetBlogPostTranslationAggregateType<T>>

    /**
     * Group by BlogPostTranslation.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostTranslationGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogPostTranslationGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogPostTranslationGroupByArgs['orderBy'] }
        : { orderBy?: BlogPostTranslationGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogPostTranslationGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogPostTranslationGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogPostTranslation model
   */
  readonly fields: BlogPostTranslationFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogPostTranslation.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogPostTranslationClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    post<T extends BlogPostDefaultArgs<ExtArgs> = {}>(args?: Subset<T, BlogPostDefaultArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions> | Null, Null, ExtArgs, GlobalOmitOptions>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogPostTranslation model
   */
  interface BlogPostTranslationFieldRefs {
    readonly id: FieldRef<"BlogPostTranslation", 'BigInt'>
    readonly postId: FieldRef<"BlogPostTranslation", 'BigInt'>
    readonly locale: FieldRef<"BlogPostTranslation", 'String'>
    readonly slug: FieldRef<"BlogPostTranslation", 'String'>
    readonly title: FieldRef<"BlogPostTranslation", 'String'>
    readonly excerpt: FieldRef<"BlogPostTranslation", 'String'>
    readonly metaTitle: FieldRef<"BlogPostTranslation", 'String'>
    readonly metaDescription: FieldRef<"BlogPostTranslation", 'String'>
    readonly coverAlt: FieldRef<"BlogPostTranslation", 'String'>
    readonly contentJson: FieldRef<"BlogPostTranslation", 'String'>
    readonly contentHtml: FieldRef<"BlogPostTranslation", 'String'>
    readonly faqJson: FieldRef<"BlogPostTranslation", 'String'>
    readonly tocJson: FieldRef<"BlogPostTranslation", 'String'>
    readonly wordCount: FieldRef<"BlogPostTranslation", 'Int'>
    readonly readingMinutes: FieldRef<"BlogPostTranslation", 'Int'>
    readonly status: FieldRef<"BlogPostTranslation", 'BlogPostStatus'>
    readonly publishedAt: FieldRef<"BlogPostTranslation", 'DateTime'>
    readonly categoryId: FieldRef<"BlogPostTranslation", 'Int'>
    readonly updatedAt: FieldRef<"BlogPostTranslation", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogPostTranslation findUnique
   */
  export type BlogPostTranslationFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter, which BlogPostTranslation to fetch.
     */
    where: BlogPostTranslationWhereUniqueInput
  }

  /**
   * BlogPostTranslation findUniqueOrThrow
   */
  export type BlogPostTranslationFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter, which BlogPostTranslation to fetch.
     */
    where: BlogPostTranslationWhereUniqueInput
  }

  /**
   * BlogPostTranslation findFirst
   */
  export type BlogPostTranslationFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter, which BlogPostTranslation to fetch.
     */
    where?: BlogPostTranslationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostTranslations to fetch.
     */
    orderBy?: BlogPostTranslationOrderByWithRelationInput | BlogPostTranslationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPostTranslations.
     */
    cursor?: BlogPostTranslationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostTranslations from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostTranslations.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostTranslations.
     */
    distinct?: BlogPostTranslationScalarFieldEnum | BlogPostTranslationScalarFieldEnum[]
  }

  /**
   * BlogPostTranslation findFirstOrThrow
   */
  export type BlogPostTranslationFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter, which BlogPostTranslation to fetch.
     */
    where?: BlogPostTranslationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostTranslations to fetch.
     */
    orderBy?: BlogPostTranslationOrderByWithRelationInput | BlogPostTranslationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPostTranslations.
     */
    cursor?: BlogPostTranslationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostTranslations from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostTranslations.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostTranslations.
     */
    distinct?: BlogPostTranslationScalarFieldEnum | BlogPostTranslationScalarFieldEnum[]
  }

  /**
   * BlogPostTranslation findMany
   */
  export type BlogPostTranslationFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter, which BlogPostTranslations to fetch.
     */
    where?: BlogPostTranslationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostTranslations to fetch.
     */
    orderBy?: BlogPostTranslationOrderByWithRelationInput | BlogPostTranslationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogPostTranslations.
     */
    cursor?: BlogPostTranslationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostTranslations from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostTranslations.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostTranslations.
     */
    distinct?: BlogPostTranslationScalarFieldEnum | BlogPostTranslationScalarFieldEnum[]
  }

  /**
   * BlogPostTranslation create
   */
  export type BlogPostTranslationCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogPostTranslation.
     */
    data: XOR<BlogPostTranslationCreateInput, BlogPostTranslationUncheckedCreateInput>
  }

  /**
   * BlogPostTranslation createMany
   */
  export type BlogPostTranslationCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogPostTranslations.
     */
    data: BlogPostTranslationCreateManyInput | BlogPostTranslationCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogPostTranslation update
   */
  export type BlogPostTranslationUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogPostTranslation.
     */
    data: XOR<BlogPostTranslationUpdateInput, BlogPostTranslationUncheckedUpdateInput>
    /**
     * Choose, which BlogPostTranslation to update.
     */
    where: BlogPostTranslationWhereUniqueInput
  }

  /**
   * BlogPostTranslation updateMany
   */
  export type BlogPostTranslationUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogPostTranslations.
     */
    data: XOR<BlogPostTranslationUpdateManyMutationInput, BlogPostTranslationUncheckedUpdateManyInput>
    /**
     * Filter which BlogPostTranslations to update
     */
    where?: BlogPostTranslationWhereInput
    /**
     * Limit how many BlogPostTranslations to update.
     */
    limit?: number
  }

  /**
   * BlogPostTranslation upsert
   */
  export type BlogPostTranslationUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogPostTranslation to update in case it exists.
     */
    where: BlogPostTranslationWhereUniqueInput
    /**
     * In case the BlogPostTranslation found by the `where` argument doesn't exist, create a new BlogPostTranslation with this data.
     */
    create: XOR<BlogPostTranslationCreateInput, BlogPostTranslationUncheckedCreateInput>
    /**
     * In case the BlogPostTranslation was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogPostTranslationUpdateInput, BlogPostTranslationUncheckedUpdateInput>
  }

  /**
   * BlogPostTranslation delete
   */
  export type BlogPostTranslationDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
    /**
     * Filter which BlogPostTranslation to delete.
     */
    where: BlogPostTranslationWhereUniqueInput
  }

  /**
   * BlogPostTranslation deleteMany
   */
  export type BlogPostTranslationDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPostTranslations to delete
     */
    where?: BlogPostTranslationWhereInput
    /**
     * Limit how many BlogPostTranslations to delete.
     */
    limit?: number
  }

  /**
   * BlogPostTranslation without action
   */
  export type BlogPostTranslationDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostTranslation
     */
    select?: BlogPostTranslationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostTranslation
     */
    omit?: BlogPostTranslationOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogPostTranslationInclude<ExtArgs> | null
  }


  /**
   * Model BlogSlugRedirect
   */

  export type AggregateBlogSlugRedirect = {
    _count: BlogSlugRedirectCountAggregateOutputType | null
    _avg: BlogSlugRedirectAvgAggregateOutputType | null
    _sum: BlogSlugRedirectSumAggregateOutputType | null
    _min: BlogSlugRedirectMinAggregateOutputType | null
    _max: BlogSlugRedirectMaxAggregateOutputType | null
  }

  export type BlogSlugRedirectAvgAggregateOutputType = {
    postId: number | null
  }

  export type BlogSlugRedirectSumAggregateOutputType = {
    postId: bigint | null
  }

  export type BlogSlugRedirectMinAggregateOutputType = {
    locale: string | null
    oldSlug: string | null
    postId: bigint | null
    createdAt: Date | null
  }

  export type BlogSlugRedirectMaxAggregateOutputType = {
    locale: string | null
    oldSlug: string | null
    postId: bigint | null
    createdAt: Date | null
  }

  export type BlogSlugRedirectCountAggregateOutputType = {
    locale: number
    oldSlug: number
    postId: number
    createdAt: number
    _all: number
  }


  export type BlogSlugRedirectAvgAggregateInputType = {
    postId?: true
  }

  export type BlogSlugRedirectSumAggregateInputType = {
    postId?: true
  }

  export type BlogSlugRedirectMinAggregateInputType = {
    locale?: true
    oldSlug?: true
    postId?: true
    createdAt?: true
  }

  export type BlogSlugRedirectMaxAggregateInputType = {
    locale?: true
    oldSlug?: true
    postId?: true
    createdAt?: true
  }

  export type BlogSlugRedirectCountAggregateInputType = {
    locale?: true
    oldSlug?: true
    postId?: true
    createdAt?: true
    _all?: true
  }

  export type BlogSlugRedirectAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogSlugRedirect to aggregate.
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSlugRedirects to fetch.
     */
    orderBy?: BlogSlugRedirectOrderByWithRelationInput | BlogSlugRedirectOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogSlugRedirectWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSlugRedirects from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSlugRedirects.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogSlugRedirects
    **/
    _count?: true | BlogSlugRedirectCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogSlugRedirectAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogSlugRedirectSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogSlugRedirectMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogSlugRedirectMaxAggregateInputType
  }

  export type GetBlogSlugRedirectAggregateType<T extends BlogSlugRedirectAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogSlugRedirect]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogSlugRedirect[P]>
      : GetScalarType<T[P], AggregateBlogSlugRedirect[P]>
  }




  export type BlogSlugRedirectGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogSlugRedirectWhereInput
    orderBy?: BlogSlugRedirectOrderByWithAggregationInput | BlogSlugRedirectOrderByWithAggregationInput[]
    by: BlogSlugRedirectScalarFieldEnum[] | BlogSlugRedirectScalarFieldEnum
    having?: BlogSlugRedirectScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogSlugRedirectCountAggregateInputType | true
    _avg?: BlogSlugRedirectAvgAggregateInputType
    _sum?: BlogSlugRedirectSumAggregateInputType
    _min?: BlogSlugRedirectMinAggregateInputType
    _max?: BlogSlugRedirectMaxAggregateInputType
  }

  export type BlogSlugRedirectGroupByOutputType = {
    locale: string
    oldSlug: string
    postId: bigint
    createdAt: Date
    _count: BlogSlugRedirectCountAggregateOutputType | null
    _avg: BlogSlugRedirectAvgAggregateOutputType | null
    _sum: BlogSlugRedirectSumAggregateOutputType | null
    _min: BlogSlugRedirectMinAggregateOutputType | null
    _max: BlogSlugRedirectMaxAggregateOutputType | null
  }

  type GetBlogSlugRedirectGroupByPayload<T extends BlogSlugRedirectGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogSlugRedirectGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogSlugRedirectGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogSlugRedirectGroupByOutputType[P]>
            : GetScalarType<T[P], BlogSlugRedirectGroupByOutputType[P]>
        }
      >
    >


  export type BlogSlugRedirectSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    locale?: boolean
    oldSlug?: boolean
    postId?: boolean
    createdAt?: boolean
    post?: boolean | BlogPostDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogSlugRedirect"]>



  export type BlogSlugRedirectSelectScalar = {
    locale?: boolean
    oldSlug?: boolean
    postId?: boolean
    createdAt?: boolean
  }

  export type BlogSlugRedirectOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"locale" | "oldSlug" | "postId" | "createdAt", ExtArgs["result"]["blogSlugRedirect"]>
  export type BlogSlugRedirectInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    post?: boolean | BlogPostDefaultArgs<ExtArgs>
  }

  export type $BlogSlugRedirectPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogSlugRedirect"
    objects: {
      post: Prisma.$BlogPostPayload<ExtArgs>
    }
    scalars: $Extensions.GetPayloadResult<{
      locale: string
      oldSlug: string
      postId: bigint
      createdAt: Date
    }, ExtArgs["result"]["blogSlugRedirect"]>
    composites: {}
  }

  type BlogSlugRedirectGetPayload<S extends boolean | null | undefined | BlogSlugRedirectDefaultArgs> = $Result.GetResult<Prisma.$BlogSlugRedirectPayload, S>

  type BlogSlugRedirectCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogSlugRedirectFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogSlugRedirectCountAggregateInputType | true
    }

  export interface BlogSlugRedirectDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogSlugRedirect'], meta: { name: 'BlogSlugRedirect' } }
    /**
     * Find zero or one BlogSlugRedirect that matches the filter.
     * @param {BlogSlugRedirectFindUniqueArgs} args - Arguments to find a BlogSlugRedirect
     * @example
     * // Get one BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogSlugRedirectFindUniqueArgs>(args: SelectSubset<T, BlogSlugRedirectFindUniqueArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogSlugRedirect that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogSlugRedirectFindUniqueOrThrowArgs} args - Arguments to find a BlogSlugRedirect
     * @example
     * // Get one BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogSlugRedirectFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogSlugRedirectFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogSlugRedirect that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectFindFirstArgs} args - Arguments to find a BlogSlugRedirect
     * @example
     * // Get one BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogSlugRedirectFindFirstArgs>(args?: SelectSubset<T, BlogSlugRedirectFindFirstArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogSlugRedirect that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectFindFirstOrThrowArgs} args - Arguments to find a BlogSlugRedirect
     * @example
     * // Get one BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogSlugRedirectFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogSlugRedirectFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogSlugRedirects that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogSlugRedirects
     * const blogSlugRedirects = await prisma.blogSlugRedirect.findMany()
     * 
     * // Get first 10 BlogSlugRedirects
     * const blogSlugRedirects = await prisma.blogSlugRedirect.findMany({ take: 10 })
     * 
     * // Only select the `locale`
     * const blogSlugRedirectWithLocaleOnly = await prisma.blogSlugRedirect.findMany({ select: { locale: true } })
     * 
     */
    findMany<T extends BlogSlugRedirectFindManyArgs>(args?: SelectSubset<T, BlogSlugRedirectFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogSlugRedirect.
     * @param {BlogSlugRedirectCreateArgs} args - Arguments to create a BlogSlugRedirect.
     * @example
     * // Create one BlogSlugRedirect
     * const BlogSlugRedirect = await prisma.blogSlugRedirect.create({
     *   data: {
     *     // ... data to create a BlogSlugRedirect
     *   }
     * })
     * 
     */
    create<T extends BlogSlugRedirectCreateArgs>(args: SelectSubset<T, BlogSlugRedirectCreateArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogSlugRedirects.
     * @param {BlogSlugRedirectCreateManyArgs} args - Arguments to create many BlogSlugRedirects.
     * @example
     * // Create many BlogSlugRedirects
     * const blogSlugRedirect = await prisma.blogSlugRedirect.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogSlugRedirectCreateManyArgs>(args?: SelectSubset<T, BlogSlugRedirectCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogSlugRedirect.
     * @param {BlogSlugRedirectDeleteArgs} args - Arguments to delete one BlogSlugRedirect.
     * @example
     * // Delete one BlogSlugRedirect
     * const BlogSlugRedirect = await prisma.blogSlugRedirect.delete({
     *   where: {
     *     // ... filter to delete one BlogSlugRedirect
     *   }
     * })
     * 
     */
    delete<T extends BlogSlugRedirectDeleteArgs>(args: SelectSubset<T, BlogSlugRedirectDeleteArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogSlugRedirect.
     * @param {BlogSlugRedirectUpdateArgs} args - Arguments to update one BlogSlugRedirect.
     * @example
     * // Update one BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogSlugRedirectUpdateArgs>(args: SelectSubset<T, BlogSlugRedirectUpdateArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogSlugRedirects.
     * @param {BlogSlugRedirectDeleteManyArgs} args - Arguments to filter BlogSlugRedirects to delete.
     * @example
     * // Delete a few BlogSlugRedirects
     * const { count } = await prisma.blogSlugRedirect.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogSlugRedirectDeleteManyArgs>(args?: SelectSubset<T, BlogSlugRedirectDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogSlugRedirects.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogSlugRedirects
     * const blogSlugRedirect = await prisma.blogSlugRedirect.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogSlugRedirectUpdateManyArgs>(args: SelectSubset<T, BlogSlugRedirectUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogSlugRedirect.
     * @param {BlogSlugRedirectUpsertArgs} args - Arguments to update or create a BlogSlugRedirect.
     * @example
     * // Update or create a BlogSlugRedirect
     * const blogSlugRedirect = await prisma.blogSlugRedirect.upsert({
     *   create: {
     *     // ... data to create a BlogSlugRedirect
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogSlugRedirect we want to update
     *   }
     * })
     */
    upsert<T extends BlogSlugRedirectUpsertArgs>(args: SelectSubset<T, BlogSlugRedirectUpsertArgs<ExtArgs>>): Prisma__BlogSlugRedirectClient<$Result.GetResult<Prisma.$BlogSlugRedirectPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogSlugRedirects.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectCountArgs} args - Arguments to filter BlogSlugRedirects to count.
     * @example
     * // Count the number of BlogSlugRedirects
     * const count = await prisma.blogSlugRedirect.count({
     *   where: {
     *     // ... the filter for the BlogSlugRedirects we want to count
     *   }
     * })
    **/
    count<T extends BlogSlugRedirectCountArgs>(
      args?: Subset<T, BlogSlugRedirectCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogSlugRedirectCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogSlugRedirect.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogSlugRedirectAggregateArgs>(args: Subset<T, BlogSlugRedirectAggregateArgs>): Prisma.PrismaPromise<GetBlogSlugRedirectAggregateType<T>>

    /**
     * Group by BlogSlugRedirect.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSlugRedirectGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogSlugRedirectGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogSlugRedirectGroupByArgs['orderBy'] }
        : { orderBy?: BlogSlugRedirectGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogSlugRedirectGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogSlugRedirectGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogSlugRedirect model
   */
  readonly fields: BlogSlugRedirectFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogSlugRedirect.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogSlugRedirectClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    post<T extends BlogPostDefaultArgs<ExtArgs> = {}>(args?: Subset<T, BlogPostDefaultArgs<ExtArgs>>): Prisma__BlogPostClient<$Result.GetResult<Prisma.$BlogPostPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions> | Null, Null, ExtArgs, GlobalOmitOptions>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogSlugRedirect model
   */
  interface BlogSlugRedirectFieldRefs {
    readonly locale: FieldRef<"BlogSlugRedirect", 'String'>
    readonly oldSlug: FieldRef<"BlogSlugRedirect", 'String'>
    readonly postId: FieldRef<"BlogSlugRedirect", 'BigInt'>
    readonly createdAt: FieldRef<"BlogSlugRedirect", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogSlugRedirect findUnique
   */
  export type BlogSlugRedirectFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter, which BlogSlugRedirect to fetch.
     */
    where: BlogSlugRedirectWhereUniqueInput
  }

  /**
   * BlogSlugRedirect findUniqueOrThrow
   */
  export type BlogSlugRedirectFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter, which BlogSlugRedirect to fetch.
     */
    where: BlogSlugRedirectWhereUniqueInput
  }

  /**
   * BlogSlugRedirect findFirst
   */
  export type BlogSlugRedirectFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter, which BlogSlugRedirect to fetch.
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSlugRedirects to fetch.
     */
    orderBy?: BlogSlugRedirectOrderByWithRelationInput | BlogSlugRedirectOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogSlugRedirects.
     */
    cursor?: BlogSlugRedirectWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSlugRedirects from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSlugRedirects.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSlugRedirects.
     */
    distinct?: BlogSlugRedirectScalarFieldEnum | BlogSlugRedirectScalarFieldEnum[]
  }

  /**
   * BlogSlugRedirect findFirstOrThrow
   */
  export type BlogSlugRedirectFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter, which BlogSlugRedirect to fetch.
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSlugRedirects to fetch.
     */
    orderBy?: BlogSlugRedirectOrderByWithRelationInput | BlogSlugRedirectOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogSlugRedirects.
     */
    cursor?: BlogSlugRedirectWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSlugRedirects from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSlugRedirects.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSlugRedirects.
     */
    distinct?: BlogSlugRedirectScalarFieldEnum | BlogSlugRedirectScalarFieldEnum[]
  }

  /**
   * BlogSlugRedirect findMany
   */
  export type BlogSlugRedirectFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter, which BlogSlugRedirects to fetch.
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSlugRedirects to fetch.
     */
    orderBy?: BlogSlugRedirectOrderByWithRelationInput | BlogSlugRedirectOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogSlugRedirects.
     */
    cursor?: BlogSlugRedirectWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSlugRedirects from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSlugRedirects.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSlugRedirects.
     */
    distinct?: BlogSlugRedirectScalarFieldEnum | BlogSlugRedirectScalarFieldEnum[]
  }

  /**
   * BlogSlugRedirect create
   */
  export type BlogSlugRedirectCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogSlugRedirect.
     */
    data: XOR<BlogSlugRedirectCreateInput, BlogSlugRedirectUncheckedCreateInput>
  }

  /**
   * BlogSlugRedirect createMany
   */
  export type BlogSlugRedirectCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogSlugRedirects.
     */
    data: BlogSlugRedirectCreateManyInput | BlogSlugRedirectCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogSlugRedirect update
   */
  export type BlogSlugRedirectUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogSlugRedirect.
     */
    data: XOR<BlogSlugRedirectUpdateInput, BlogSlugRedirectUncheckedUpdateInput>
    /**
     * Choose, which BlogSlugRedirect to update.
     */
    where: BlogSlugRedirectWhereUniqueInput
  }

  /**
   * BlogSlugRedirect updateMany
   */
  export type BlogSlugRedirectUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogSlugRedirects.
     */
    data: XOR<BlogSlugRedirectUpdateManyMutationInput, BlogSlugRedirectUncheckedUpdateManyInput>
    /**
     * Filter which BlogSlugRedirects to update
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * Limit how many BlogSlugRedirects to update.
     */
    limit?: number
  }

  /**
   * BlogSlugRedirect upsert
   */
  export type BlogSlugRedirectUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogSlugRedirect to update in case it exists.
     */
    where: BlogSlugRedirectWhereUniqueInput
    /**
     * In case the BlogSlugRedirect found by the `where` argument doesn't exist, create a new BlogSlugRedirect with this data.
     */
    create: XOR<BlogSlugRedirectCreateInput, BlogSlugRedirectUncheckedCreateInput>
    /**
     * In case the BlogSlugRedirect was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogSlugRedirectUpdateInput, BlogSlugRedirectUncheckedUpdateInput>
  }

  /**
   * BlogSlugRedirect delete
   */
  export type BlogSlugRedirectDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
    /**
     * Filter which BlogSlugRedirect to delete.
     */
    where: BlogSlugRedirectWhereUniqueInput
  }

  /**
   * BlogSlugRedirect deleteMany
   */
  export type BlogSlugRedirectDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogSlugRedirects to delete
     */
    where?: BlogSlugRedirectWhereInput
    /**
     * Limit how many BlogSlugRedirects to delete.
     */
    limit?: number
  }

  /**
   * BlogSlugRedirect without action
   */
  export type BlogSlugRedirectDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSlugRedirect
     */
    select?: BlogSlugRedirectSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSlugRedirect
     */
    omit?: BlogSlugRedirectOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogSlugRedirectInclude<ExtArgs> | null
  }


  /**
   * Model BlogAdSlot
   */

  export type AggregateBlogAdSlot = {
    _count: BlogAdSlotCountAggregateOutputType | null
    _avg: BlogAdSlotAvgAggregateOutputType | null
    _sum: BlogAdSlotSumAggregateOutputType | null
    _min: BlogAdSlotMinAggregateOutputType | null
    _max: BlogAdSlotMaxAggregateOutputType | null
  }

  export type BlogAdSlotAvgAggregateOutputType = {
    id: number | null
    updatedBy: number | null
  }

  export type BlogAdSlotSumAggregateOutputType = {
    id: number | null
    updatedBy: bigint | null
  }

  export type BlogAdSlotMinAggregateOutputType = {
    id: number | null
    slotKey: string | null
    provider: $Enums.BlogAdProvider | null
    adsenseSlotId: string | null
    updatedBy: bigint | null
    updatedAt: Date | null
  }

  export type BlogAdSlotMaxAggregateOutputType = {
    id: number | null
    slotKey: string | null
    provider: $Enums.BlogAdProvider | null
    adsenseSlotId: string | null
    updatedBy: bigint | null
    updatedAt: Date | null
  }

  export type BlogAdSlotCountAggregateOutputType = {
    id: number
    slotKey: number
    provider: number
    adsenseSlotId: number
    updatedBy: number
    updatedAt: number
    _all: number
  }


  export type BlogAdSlotAvgAggregateInputType = {
    id?: true
    updatedBy?: true
  }

  export type BlogAdSlotSumAggregateInputType = {
    id?: true
    updatedBy?: true
  }

  export type BlogAdSlotMinAggregateInputType = {
    id?: true
    slotKey?: true
    provider?: true
    adsenseSlotId?: true
    updatedBy?: true
    updatedAt?: true
  }

  export type BlogAdSlotMaxAggregateInputType = {
    id?: true
    slotKey?: true
    provider?: true
    adsenseSlotId?: true
    updatedBy?: true
    updatedAt?: true
  }

  export type BlogAdSlotCountAggregateInputType = {
    id?: true
    slotKey?: true
    provider?: true
    adsenseSlotId?: true
    updatedBy?: true
    updatedAt?: true
    _all?: true
  }

  export type BlogAdSlotAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdSlot to aggregate.
     */
    where?: BlogAdSlotWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdSlots to fetch.
     */
    orderBy?: BlogAdSlotOrderByWithRelationInput | BlogAdSlotOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogAdSlotWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdSlots from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdSlots.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogAdSlots
    **/
    _count?: true | BlogAdSlotCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogAdSlotAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogAdSlotSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogAdSlotMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogAdSlotMaxAggregateInputType
  }

  export type GetBlogAdSlotAggregateType<T extends BlogAdSlotAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogAdSlot]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogAdSlot[P]>
      : GetScalarType<T[P], AggregateBlogAdSlot[P]>
  }




  export type BlogAdSlotGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogAdSlotWhereInput
    orderBy?: BlogAdSlotOrderByWithAggregationInput | BlogAdSlotOrderByWithAggregationInput[]
    by: BlogAdSlotScalarFieldEnum[] | BlogAdSlotScalarFieldEnum
    having?: BlogAdSlotScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogAdSlotCountAggregateInputType | true
    _avg?: BlogAdSlotAvgAggregateInputType
    _sum?: BlogAdSlotSumAggregateInputType
    _min?: BlogAdSlotMinAggregateInputType
    _max?: BlogAdSlotMaxAggregateInputType
  }

  export type BlogAdSlotGroupByOutputType = {
    id: number
    slotKey: string
    provider: $Enums.BlogAdProvider
    adsenseSlotId: string | null
    updatedBy: bigint | null
    updatedAt: Date
    _count: BlogAdSlotCountAggregateOutputType | null
    _avg: BlogAdSlotAvgAggregateOutputType | null
    _sum: BlogAdSlotSumAggregateOutputType | null
    _min: BlogAdSlotMinAggregateOutputType | null
    _max: BlogAdSlotMaxAggregateOutputType | null
  }

  type GetBlogAdSlotGroupByPayload<T extends BlogAdSlotGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogAdSlotGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogAdSlotGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogAdSlotGroupByOutputType[P]>
            : GetScalarType<T[P], BlogAdSlotGroupByOutputType[P]>
        }
      >
    >


  export type BlogAdSlotSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    slotKey?: boolean
    provider?: boolean
    adsenseSlotId?: boolean
    updatedBy?: boolean
    updatedAt?: boolean
    creatives?: boolean | BlogAdSlot$creativesArgs<ExtArgs>
    _count?: boolean | BlogAdSlotCountOutputTypeDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogAdSlot"]>



  export type BlogAdSlotSelectScalar = {
    id?: boolean
    slotKey?: boolean
    provider?: boolean
    adsenseSlotId?: boolean
    updatedBy?: boolean
    updatedAt?: boolean
  }

  export type BlogAdSlotOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "slotKey" | "provider" | "adsenseSlotId" | "updatedBy" | "updatedAt", ExtArgs["result"]["blogAdSlot"]>
  export type BlogAdSlotInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    creatives?: boolean | BlogAdSlot$creativesArgs<ExtArgs>
    _count?: boolean | BlogAdSlotCountOutputTypeDefaultArgs<ExtArgs>
  }

  export type $BlogAdSlotPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogAdSlot"
    objects: {
      creatives: Prisma.$BlogAdCreativePayload<ExtArgs>[]
    }
    scalars: $Extensions.GetPayloadResult<{
      id: number
      slotKey: string
      provider: $Enums.BlogAdProvider
      adsenseSlotId: string | null
      updatedBy: bigint | null
      updatedAt: Date
    }, ExtArgs["result"]["blogAdSlot"]>
    composites: {}
  }

  type BlogAdSlotGetPayload<S extends boolean | null | undefined | BlogAdSlotDefaultArgs> = $Result.GetResult<Prisma.$BlogAdSlotPayload, S>

  type BlogAdSlotCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogAdSlotFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogAdSlotCountAggregateInputType | true
    }

  export interface BlogAdSlotDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogAdSlot'], meta: { name: 'BlogAdSlot' } }
    /**
     * Find zero or one BlogAdSlot that matches the filter.
     * @param {BlogAdSlotFindUniqueArgs} args - Arguments to find a BlogAdSlot
     * @example
     * // Get one BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogAdSlotFindUniqueArgs>(args: SelectSubset<T, BlogAdSlotFindUniqueArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogAdSlot that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogAdSlotFindUniqueOrThrowArgs} args - Arguments to find a BlogAdSlot
     * @example
     * // Get one BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogAdSlotFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogAdSlotFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdSlot that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotFindFirstArgs} args - Arguments to find a BlogAdSlot
     * @example
     * // Get one BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogAdSlotFindFirstArgs>(args?: SelectSubset<T, BlogAdSlotFindFirstArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdSlot that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotFindFirstOrThrowArgs} args - Arguments to find a BlogAdSlot
     * @example
     * // Get one BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogAdSlotFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogAdSlotFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogAdSlots that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogAdSlots
     * const blogAdSlots = await prisma.blogAdSlot.findMany()
     * 
     * // Get first 10 BlogAdSlots
     * const blogAdSlots = await prisma.blogAdSlot.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const blogAdSlotWithIdOnly = await prisma.blogAdSlot.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends BlogAdSlotFindManyArgs>(args?: SelectSubset<T, BlogAdSlotFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogAdSlot.
     * @param {BlogAdSlotCreateArgs} args - Arguments to create a BlogAdSlot.
     * @example
     * // Create one BlogAdSlot
     * const BlogAdSlot = await prisma.blogAdSlot.create({
     *   data: {
     *     // ... data to create a BlogAdSlot
     *   }
     * })
     * 
     */
    create<T extends BlogAdSlotCreateArgs>(args: SelectSubset<T, BlogAdSlotCreateArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogAdSlots.
     * @param {BlogAdSlotCreateManyArgs} args - Arguments to create many BlogAdSlots.
     * @example
     * // Create many BlogAdSlots
     * const blogAdSlot = await prisma.blogAdSlot.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogAdSlotCreateManyArgs>(args?: SelectSubset<T, BlogAdSlotCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogAdSlot.
     * @param {BlogAdSlotDeleteArgs} args - Arguments to delete one BlogAdSlot.
     * @example
     * // Delete one BlogAdSlot
     * const BlogAdSlot = await prisma.blogAdSlot.delete({
     *   where: {
     *     // ... filter to delete one BlogAdSlot
     *   }
     * })
     * 
     */
    delete<T extends BlogAdSlotDeleteArgs>(args: SelectSubset<T, BlogAdSlotDeleteArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogAdSlot.
     * @param {BlogAdSlotUpdateArgs} args - Arguments to update one BlogAdSlot.
     * @example
     * // Update one BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogAdSlotUpdateArgs>(args: SelectSubset<T, BlogAdSlotUpdateArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogAdSlots.
     * @param {BlogAdSlotDeleteManyArgs} args - Arguments to filter BlogAdSlots to delete.
     * @example
     * // Delete a few BlogAdSlots
     * const { count } = await prisma.blogAdSlot.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogAdSlotDeleteManyArgs>(args?: SelectSubset<T, BlogAdSlotDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogAdSlots.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogAdSlots
     * const blogAdSlot = await prisma.blogAdSlot.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogAdSlotUpdateManyArgs>(args: SelectSubset<T, BlogAdSlotUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogAdSlot.
     * @param {BlogAdSlotUpsertArgs} args - Arguments to update or create a BlogAdSlot.
     * @example
     * // Update or create a BlogAdSlot
     * const blogAdSlot = await prisma.blogAdSlot.upsert({
     *   create: {
     *     // ... data to create a BlogAdSlot
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogAdSlot we want to update
     *   }
     * })
     */
    upsert<T extends BlogAdSlotUpsertArgs>(args: SelectSubset<T, BlogAdSlotUpsertArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogAdSlots.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotCountArgs} args - Arguments to filter BlogAdSlots to count.
     * @example
     * // Count the number of BlogAdSlots
     * const count = await prisma.blogAdSlot.count({
     *   where: {
     *     // ... the filter for the BlogAdSlots we want to count
     *   }
     * })
    **/
    count<T extends BlogAdSlotCountArgs>(
      args?: Subset<T, BlogAdSlotCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogAdSlotCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogAdSlot.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogAdSlotAggregateArgs>(args: Subset<T, BlogAdSlotAggregateArgs>): Prisma.PrismaPromise<GetBlogAdSlotAggregateType<T>>

    /**
     * Group by BlogAdSlot.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdSlotGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogAdSlotGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogAdSlotGroupByArgs['orderBy'] }
        : { orderBy?: BlogAdSlotGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogAdSlotGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogAdSlotGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogAdSlot model
   */
  readonly fields: BlogAdSlotFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogAdSlot.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogAdSlotClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    creatives<T extends BlogAdSlot$creativesArgs<ExtArgs> = {}>(args?: Subset<T, BlogAdSlot$creativesArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findMany", GlobalOmitOptions> | Null>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogAdSlot model
   */
  interface BlogAdSlotFieldRefs {
    readonly id: FieldRef<"BlogAdSlot", 'Int'>
    readonly slotKey: FieldRef<"BlogAdSlot", 'String'>
    readonly provider: FieldRef<"BlogAdSlot", 'BlogAdProvider'>
    readonly adsenseSlotId: FieldRef<"BlogAdSlot", 'String'>
    readonly updatedBy: FieldRef<"BlogAdSlot", 'BigInt'>
    readonly updatedAt: FieldRef<"BlogAdSlot", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogAdSlot findUnique
   */
  export type BlogAdSlotFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdSlot to fetch.
     */
    where: BlogAdSlotWhereUniqueInput
  }

  /**
   * BlogAdSlot findUniqueOrThrow
   */
  export type BlogAdSlotFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdSlot to fetch.
     */
    where: BlogAdSlotWhereUniqueInput
  }

  /**
   * BlogAdSlot findFirst
   */
  export type BlogAdSlotFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdSlot to fetch.
     */
    where?: BlogAdSlotWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdSlots to fetch.
     */
    orderBy?: BlogAdSlotOrderByWithRelationInput | BlogAdSlotOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdSlots.
     */
    cursor?: BlogAdSlotWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdSlots from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdSlots.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdSlots.
     */
    distinct?: BlogAdSlotScalarFieldEnum | BlogAdSlotScalarFieldEnum[]
  }

  /**
   * BlogAdSlot findFirstOrThrow
   */
  export type BlogAdSlotFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdSlot to fetch.
     */
    where?: BlogAdSlotWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdSlots to fetch.
     */
    orderBy?: BlogAdSlotOrderByWithRelationInput | BlogAdSlotOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdSlots.
     */
    cursor?: BlogAdSlotWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdSlots from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdSlots.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdSlots.
     */
    distinct?: BlogAdSlotScalarFieldEnum | BlogAdSlotScalarFieldEnum[]
  }

  /**
   * BlogAdSlot findMany
   */
  export type BlogAdSlotFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdSlots to fetch.
     */
    where?: BlogAdSlotWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdSlots to fetch.
     */
    orderBy?: BlogAdSlotOrderByWithRelationInput | BlogAdSlotOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogAdSlots.
     */
    cursor?: BlogAdSlotWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdSlots from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdSlots.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdSlots.
     */
    distinct?: BlogAdSlotScalarFieldEnum | BlogAdSlotScalarFieldEnum[]
  }

  /**
   * BlogAdSlot create
   */
  export type BlogAdSlotCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogAdSlot.
     */
    data: XOR<BlogAdSlotCreateInput, BlogAdSlotUncheckedCreateInput>
  }

  /**
   * BlogAdSlot createMany
   */
  export type BlogAdSlotCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogAdSlots.
     */
    data: BlogAdSlotCreateManyInput | BlogAdSlotCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogAdSlot update
   */
  export type BlogAdSlotUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogAdSlot.
     */
    data: XOR<BlogAdSlotUpdateInput, BlogAdSlotUncheckedUpdateInput>
    /**
     * Choose, which BlogAdSlot to update.
     */
    where: BlogAdSlotWhereUniqueInput
  }

  /**
   * BlogAdSlot updateMany
   */
  export type BlogAdSlotUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogAdSlots.
     */
    data: XOR<BlogAdSlotUpdateManyMutationInput, BlogAdSlotUncheckedUpdateManyInput>
    /**
     * Filter which BlogAdSlots to update
     */
    where?: BlogAdSlotWhereInput
    /**
     * Limit how many BlogAdSlots to update.
     */
    limit?: number
  }

  /**
   * BlogAdSlot upsert
   */
  export type BlogAdSlotUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogAdSlot to update in case it exists.
     */
    where: BlogAdSlotWhereUniqueInput
    /**
     * In case the BlogAdSlot found by the `where` argument doesn't exist, create a new BlogAdSlot with this data.
     */
    create: XOR<BlogAdSlotCreateInput, BlogAdSlotUncheckedCreateInput>
    /**
     * In case the BlogAdSlot was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogAdSlotUpdateInput, BlogAdSlotUncheckedUpdateInput>
  }

  /**
   * BlogAdSlot delete
   */
  export type BlogAdSlotDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
    /**
     * Filter which BlogAdSlot to delete.
     */
    where: BlogAdSlotWhereUniqueInput
  }

  /**
   * BlogAdSlot deleteMany
   */
  export type BlogAdSlotDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdSlots to delete
     */
    where?: BlogAdSlotWhereInput
    /**
     * Limit how many BlogAdSlots to delete.
     */
    limit?: number
  }

  /**
   * BlogAdSlot.creatives
   */
  export type BlogAdSlot$creativesArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    where?: BlogAdCreativeWhereInput
    orderBy?: BlogAdCreativeOrderByWithRelationInput | BlogAdCreativeOrderByWithRelationInput[]
    cursor?: BlogAdCreativeWhereUniqueInput
    take?: number
    skip?: number
    distinct?: BlogAdCreativeScalarFieldEnum | BlogAdCreativeScalarFieldEnum[]
  }

  /**
   * BlogAdSlot without action
   */
  export type BlogAdSlotDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdSlot
     */
    select?: BlogAdSlotSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdSlot
     */
    omit?: BlogAdSlotOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdSlotInclude<ExtArgs> | null
  }


  /**
   * Model BlogAdCreative
   */

  export type AggregateBlogAdCreative = {
    _count: BlogAdCreativeCountAggregateOutputType | null
    _avg: BlogAdCreativeAvgAggregateOutputType | null
    _sum: BlogAdCreativeSumAggregateOutputType | null
    _min: BlogAdCreativeMinAggregateOutputType | null
    _max: BlogAdCreativeMaxAggregateOutputType | null
  }

  export type BlogAdCreativeAvgAggregateOutputType = {
    id: number | null
    slotId: number | null
    weight: number | null
  }

  export type BlogAdCreativeSumAggregateOutputType = {
    id: number | null
    slotId: number | null
    weight: number | null
  }

  export type BlogAdCreativeMinAggregateOutputType = {
    id: number | null
    slotId: number | null
    name: string | null
    imageUrl: string | null
    mobileImageUrl: string | null
    linkUrl: string | null
    alt: string | null
    weight: number | null
    startsAt: Date | null
    endsAt: Date | null
    active: boolean | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogAdCreativeMaxAggregateOutputType = {
    id: number | null
    slotId: number | null
    name: string | null
    imageUrl: string | null
    mobileImageUrl: string | null
    linkUrl: string | null
    alt: string | null
    weight: number | null
    startsAt: Date | null
    endsAt: Date | null
    active: boolean | null
    createdAt: Date | null
    updatedAt: Date | null
    deletedAt: Date | null
  }

  export type BlogAdCreativeCountAggregateOutputType = {
    id: number
    slotId: number
    name: number
    imageUrl: number
    mobileImageUrl: number
    linkUrl: number
    alt: number
    weight: number
    startsAt: number
    endsAt: number
    active: number
    createdAt: number
    updatedAt: number
    deletedAt: number
    _all: number
  }


  export type BlogAdCreativeAvgAggregateInputType = {
    id?: true
    slotId?: true
    weight?: true
  }

  export type BlogAdCreativeSumAggregateInputType = {
    id?: true
    slotId?: true
    weight?: true
  }

  export type BlogAdCreativeMinAggregateInputType = {
    id?: true
    slotId?: true
    name?: true
    imageUrl?: true
    mobileImageUrl?: true
    linkUrl?: true
    alt?: true
    weight?: true
    startsAt?: true
    endsAt?: true
    active?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogAdCreativeMaxAggregateInputType = {
    id?: true
    slotId?: true
    name?: true
    imageUrl?: true
    mobileImageUrl?: true
    linkUrl?: true
    alt?: true
    weight?: true
    startsAt?: true
    endsAt?: true
    active?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
  }

  export type BlogAdCreativeCountAggregateInputType = {
    id?: true
    slotId?: true
    name?: true
    imageUrl?: true
    mobileImageUrl?: true
    linkUrl?: true
    alt?: true
    weight?: true
    startsAt?: true
    endsAt?: true
    active?: true
    createdAt?: true
    updatedAt?: true
    deletedAt?: true
    _all?: true
  }

  export type BlogAdCreativeAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdCreative to aggregate.
     */
    where?: BlogAdCreativeWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdCreatives to fetch.
     */
    orderBy?: BlogAdCreativeOrderByWithRelationInput | BlogAdCreativeOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogAdCreativeWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdCreatives from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdCreatives.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogAdCreatives
    **/
    _count?: true | BlogAdCreativeCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogAdCreativeAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogAdCreativeSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogAdCreativeMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogAdCreativeMaxAggregateInputType
  }

  export type GetBlogAdCreativeAggregateType<T extends BlogAdCreativeAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogAdCreative]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogAdCreative[P]>
      : GetScalarType<T[P], AggregateBlogAdCreative[P]>
  }




  export type BlogAdCreativeGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogAdCreativeWhereInput
    orderBy?: BlogAdCreativeOrderByWithAggregationInput | BlogAdCreativeOrderByWithAggregationInput[]
    by: BlogAdCreativeScalarFieldEnum[] | BlogAdCreativeScalarFieldEnum
    having?: BlogAdCreativeScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogAdCreativeCountAggregateInputType | true
    _avg?: BlogAdCreativeAvgAggregateInputType
    _sum?: BlogAdCreativeSumAggregateInputType
    _min?: BlogAdCreativeMinAggregateInputType
    _max?: BlogAdCreativeMaxAggregateInputType
  }

  export type BlogAdCreativeGroupByOutputType = {
    id: number
    slotId: number
    name: string
    imageUrl: string
    mobileImageUrl: string | null
    linkUrl: string
    alt: string
    weight: number
    startsAt: Date | null
    endsAt: Date | null
    active: boolean
    createdAt: Date
    updatedAt: Date
    deletedAt: Date | null
    _count: BlogAdCreativeCountAggregateOutputType | null
    _avg: BlogAdCreativeAvgAggregateOutputType | null
    _sum: BlogAdCreativeSumAggregateOutputType | null
    _min: BlogAdCreativeMinAggregateOutputType | null
    _max: BlogAdCreativeMaxAggregateOutputType | null
  }

  type GetBlogAdCreativeGroupByPayload<T extends BlogAdCreativeGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogAdCreativeGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogAdCreativeGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogAdCreativeGroupByOutputType[P]>
            : GetScalarType<T[P], BlogAdCreativeGroupByOutputType[P]>
        }
      >
    >


  export type BlogAdCreativeSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    slotId?: boolean
    name?: boolean
    imageUrl?: boolean
    mobileImageUrl?: boolean
    linkUrl?: boolean
    alt?: boolean
    weight?: boolean
    startsAt?: boolean
    endsAt?: boolean
    active?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
    slot?: boolean | BlogAdSlotDefaultArgs<ExtArgs>
  }, ExtArgs["result"]["blogAdCreative"]>



  export type BlogAdCreativeSelectScalar = {
    id?: boolean
    slotId?: boolean
    name?: boolean
    imageUrl?: boolean
    mobileImageUrl?: boolean
    linkUrl?: boolean
    alt?: boolean
    weight?: boolean
    startsAt?: boolean
    endsAt?: boolean
    active?: boolean
    createdAt?: boolean
    updatedAt?: boolean
    deletedAt?: boolean
  }

  export type BlogAdCreativeOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "slotId" | "name" | "imageUrl" | "mobileImageUrl" | "linkUrl" | "alt" | "weight" | "startsAt" | "endsAt" | "active" | "createdAt" | "updatedAt" | "deletedAt", ExtArgs["result"]["blogAdCreative"]>
  export type BlogAdCreativeInclude<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    slot?: boolean | BlogAdSlotDefaultArgs<ExtArgs>
  }

  export type $BlogAdCreativePayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogAdCreative"
    objects: {
      slot: Prisma.$BlogAdSlotPayload<ExtArgs>
    }
    scalars: $Extensions.GetPayloadResult<{
      id: number
      slotId: number
      name: string
      imageUrl: string
      mobileImageUrl: string | null
      linkUrl: string
      alt: string
      weight: number
      startsAt: Date | null
      endsAt: Date | null
      active: boolean
      createdAt: Date
      updatedAt: Date
      deletedAt: Date | null
    }, ExtArgs["result"]["blogAdCreative"]>
    composites: {}
  }

  type BlogAdCreativeGetPayload<S extends boolean | null | undefined | BlogAdCreativeDefaultArgs> = $Result.GetResult<Prisma.$BlogAdCreativePayload, S>

  type BlogAdCreativeCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogAdCreativeFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogAdCreativeCountAggregateInputType | true
    }

  export interface BlogAdCreativeDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogAdCreative'], meta: { name: 'BlogAdCreative' } }
    /**
     * Find zero or one BlogAdCreative that matches the filter.
     * @param {BlogAdCreativeFindUniqueArgs} args - Arguments to find a BlogAdCreative
     * @example
     * // Get one BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogAdCreativeFindUniqueArgs>(args: SelectSubset<T, BlogAdCreativeFindUniqueArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogAdCreative that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogAdCreativeFindUniqueOrThrowArgs} args - Arguments to find a BlogAdCreative
     * @example
     * // Get one BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogAdCreativeFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogAdCreativeFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdCreative that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeFindFirstArgs} args - Arguments to find a BlogAdCreative
     * @example
     * // Get one BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogAdCreativeFindFirstArgs>(args?: SelectSubset<T, BlogAdCreativeFindFirstArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdCreative that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeFindFirstOrThrowArgs} args - Arguments to find a BlogAdCreative
     * @example
     * // Get one BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogAdCreativeFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogAdCreativeFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogAdCreatives that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogAdCreatives
     * const blogAdCreatives = await prisma.blogAdCreative.findMany()
     * 
     * // Get first 10 BlogAdCreatives
     * const blogAdCreatives = await prisma.blogAdCreative.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const blogAdCreativeWithIdOnly = await prisma.blogAdCreative.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends BlogAdCreativeFindManyArgs>(args?: SelectSubset<T, BlogAdCreativeFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogAdCreative.
     * @param {BlogAdCreativeCreateArgs} args - Arguments to create a BlogAdCreative.
     * @example
     * // Create one BlogAdCreative
     * const BlogAdCreative = await prisma.blogAdCreative.create({
     *   data: {
     *     // ... data to create a BlogAdCreative
     *   }
     * })
     * 
     */
    create<T extends BlogAdCreativeCreateArgs>(args: SelectSubset<T, BlogAdCreativeCreateArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogAdCreatives.
     * @param {BlogAdCreativeCreateManyArgs} args - Arguments to create many BlogAdCreatives.
     * @example
     * // Create many BlogAdCreatives
     * const blogAdCreative = await prisma.blogAdCreative.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogAdCreativeCreateManyArgs>(args?: SelectSubset<T, BlogAdCreativeCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogAdCreative.
     * @param {BlogAdCreativeDeleteArgs} args - Arguments to delete one BlogAdCreative.
     * @example
     * // Delete one BlogAdCreative
     * const BlogAdCreative = await prisma.blogAdCreative.delete({
     *   where: {
     *     // ... filter to delete one BlogAdCreative
     *   }
     * })
     * 
     */
    delete<T extends BlogAdCreativeDeleteArgs>(args: SelectSubset<T, BlogAdCreativeDeleteArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogAdCreative.
     * @param {BlogAdCreativeUpdateArgs} args - Arguments to update one BlogAdCreative.
     * @example
     * // Update one BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogAdCreativeUpdateArgs>(args: SelectSubset<T, BlogAdCreativeUpdateArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogAdCreatives.
     * @param {BlogAdCreativeDeleteManyArgs} args - Arguments to filter BlogAdCreatives to delete.
     * @example
     * // Delete a few BlogAdCreatives
     * const { count } = await prisma.blogAdCreative.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogAdCreativeDeleteManyArgs>(args?: SelectSubset<T, BlogAdCreativeDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogAdCreatives.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogAdCreatives
     * const blogAdCreative = await prisma.blogAdCreative.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogAdCreativeUpdateManyArgs>(args: SelectSubset<T, BlogAdCreativeUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogAdCreative.
     * @param {BlogAdCreativeUpsertArgs} args - Arguments to update or create a BlogAdCreative.
     * @example
     * // Update or create a BlogAdCreative
     * const blogAdCreative = await prisma.blogAdCreative.upsert({
     *   create: {
     *     // ... data to create a BlogAdCreative
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogAdCreative we want to update
     *   }
     * })
     */
    upsert<T extends BlogAdCreativeUpsertArgs>(args: SelectSubset<T, BlogAdCreativeUpsertArgs<ExtArgs>>): Prisma__BlogAdCreativeClient<$Result.GetResult<Prisma.$BlogAdCreativePayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogAdCreatives.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeCountArgs} args - Arguments to filter BlogAdCreatives to count.
     * @example
     * // Count the number of BlogAdCreatives
     * const count = await prisma.blogAdCreative.count({
     *   where: {
     *     // ... the filter for the BlogAdCreatives we want to count
     *   }
     * })
    **/
    count<T extends BlogAdCreativeCountArgs>(
      args?: Subset<T, BlogAdCreativeCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogAdCreativeCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogAdCreative.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogAdCreativeAggregateArgs>(args: Subset<T, BlogAdCreativeAggregateArgs>): Prisma.PrismaPromise<GetBlogAdCreativeAggregateType<T>>

    /**
     * Group by BlogAdCreative.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdCreativeGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogAdCreativeGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogAdCreativeGroupByArgs['orderBy'] }
        : { orderBy?: BlogAdCreativeGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogAdCreativeGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogAdCreativeGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogAdCreative model
   */
  readonly fields: BlogAdCreativeFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogAdCreative.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogAdCreativeClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    slot<T extends BlogAdSlotDefaultArgs<ExtArgs> = {}>(args?: Subset<T, BlogAdSlotDefaultArgs<ExtArgs>>): Prisma__BlogAdSlotClient<$Result.GetResult<Prisma.$BlogAdSlotPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions> | Null, Null, ExtArgs, GlobalOmitOptions>
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogAdCreative model
   */
  interface BlogAdCreativeFieldRefs {
    readonly id: FieldRef<"BlogAdCreative", 'Int'>
    readonly slotId: FieldRef<"BlogAdCreative", 'Int'>
    readonly name: FieldRef<"BlogAdCreative", 'String'>
    readonly imageUrl: FieldRef<"BlogAdCreative", 'String'>
    readonly mobileImageUrl: FieldRef<"BlogAdCreative", 'String'>
    readonly linkUrl: FieldRef<"BlogAdCreative", 'String'>
    readonly alt: FieldRef<"BlogAdCreative", 'String'>
    readonly weight: FieldRef<"BlogAdCreative", 'Int'>
    readonly startsAt: FieldRef<"BlogAdCreative", 'DateTime'>
    readonly endsAt: FieldRef<"BlogAdCreative", 'DateTime'>
    readonly active: FieldRef<"BlogAdCreative", 'Boolean'>
    readonly createdAt: FieldRef<"BlogAdCreative", 'DateTime'>
    readonly updatedAt: FieldRef<"BlogAdCreative", 'DateTime'>
    readonly deletedAt: FieldRef<"BlogAdCreative", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * BlogAdCreative findUnique
   */
  export type BlogAdCreativeFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdCreative to fetch.
     */
    where: BlogAdCreativeWhereUniqueInput
  }

  /**
   * BlogAdCreative findUniqueOrThrow
   */
  export type BlogAdCreativeFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdCreative to fetch.
     */
    where: BlogAdCreativeWhereUniqueInput
  }

  /**
   * BlogAdCreative findFirst
   */
  export type BlogAdCreativeFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdCreative to fetch.
     */
    where?: BlogAdCreativeWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdCreatives to fetch.
     */
    orderBy?: BlogAdCreativeOrderByWithRelationInput | BlogAdCreativeOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdCreatives.
     */
    cursor?: BlogAdCreativeWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdCreatives from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdCreatives.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdCreatives.
     */
    distinct?: BlogAdCreativeScalarFieldEnum | BlogAdCreativeScalarFieldEnum[]
  }

  /**
   * BlogAdCreative findFirstOrThrow
   */
  export type BlogAdCreativeFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdCreative to fetch.
     */
    where?: BlogAdCreativeWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdCreatives to fetch.
     */
    orderBy?: BlogAdCreativeOrderByWithRelationInput | BlogAdCreativeOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdCreatives.
     */
    cursor?: BlogAdCreativeWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdCreatives from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdCreatives.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdCreatives.
     */
    distinct?: BlogAdCreativeScalarFieldEnum | BlogAdCreativeScalarFieldEnum[]
  }

  /**
   * BlogAdCreative findMany
   */
  export type BlogAdCreativeFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter, which BlogAdCreatives to fetch.
     */
    where?: BlogAdCreativeWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdCreatives to fetch.
     */
    orderBy?: BlogAdCreativeOrderByWithRelationInput | BlogAdCreativeOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogAdCreatives.
     */
    cursor?: BlogAdCreativeWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdCreatives from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdCreatives.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdCreatives.
     */
    distinct?: BlogAdCreativeScalarFieldEnum | BlogAdCreativeScalarFieldEnum[]
  }

  /**
   * BlogAdCreative create
   */
  export type BlogAdCreativeCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * The data needed to create a BlogAdCreative.
     */
    data: XOR<BlogAdCreativeCreateInput, BlogAdCreativeUncheckedCreateInput>
  }

  /**
   * BlogAdCreative createMany
   */
  export type BlogAdCreativeCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogAdCreatives.
     */
    data: BlogAdCreativeCreateManyInput | BlogAdCreativeCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogAdCreative update
   */
  export type BlogAdCreativeUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * The data needed to update a BlogAdCreative.
     */
    data: XOR<BlogAdCreativeUpdateInput, BlogAdCreativeUncheckedUpdateInput>
    /**
     * Choose, which BlogAdCreative to update.
     */
    where: BlogAdCreativeWhereUniqueInput
  }

  /**
   * BlogAdCreative updateMany
   */
  export type BlogAdCreativeUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogAdCreatives.
     */
    data: XOR<BlogAdCreativeUpdateManyMutationInput, BlogAdCreativeUncheckedUpdateManyInput>
    /**
     * Filter which BlogAdCreatives to update
     */
    where?: BlogAdCreativeWhereInput
    /**
     * Limit how many BlogAdCreatives to update.
     */
    limit?: number
  }

  /**
   * BlogAdCreative upsert
   */
  export type BlogAdCreativeUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * The filter to search for the BlogAdCreative to update in case it exists.
     */
    where: BlogAdCreativeWhereUniqueInput
    /**
     * In case the BlogAdCreative found by the `where` argument doesn't exist, create a new BlogAdCreative with this data.
     */
    create: XOR<BlogAdCreativeCreateInput, BlogAdCreativeUncheckedCreateInput>
    /**
     * In case the BlogAdCreative was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogAdCreativeUpdateInput, BlogAdCreativeUncheckedUpdateInput>
  }

  /**
   * BlogAdCreative delete
   */
  export type BlogAdCreativeDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
    /**
     * Filter which BlogAdCreative to delete.
     */
    where: BlogAdCreativeWhereUniqueInput
  }

  /**
   * BlogAdCreative deleteMany
   */
  export type BlogAdCreativeDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdCreatives to delete
     */
    where?: BlogAdCreativeWhereInput
    /**
     * Limit how many BlogAdCreatives to delete.
     */
    limit?: number
  }

  /**
   * BlogAdCreative without action
   */
  export type BlogAdCreativeDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdCreative
     */
    select?: BlogAdCreativeSelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdCreative
     */
    omit?: BlogAdCreativeOmit<ExtArgs> | null
    /**
     * Choose, which related nodes to fetch as well
     */
    include?: BlogAdCreativeInclude<ExtArgs> | null
  }


  /**
   * Model BlogPostDaily
   */

  export type AggregateBlogPostDaily = {
    _count: BlogPostDailyCountAggregateOutputType | null
    _avg: BlogPostDailyAvgAggregateOutputType | null
    _sum: BlogPostDailySumAggregateOutputType | null
    _min: BlogPostDailyMinAggregateOutputType | null
    _max: BlogPostDailyMaxAggregateOutputType | null
  }

  export type BlogPostDailyAvgAggregateOutputType = {
    postId: number | null
    views: number | null
    uniques: number | null
    readCount: number | null
    readSeconds: number | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogPostDailySumAggregateOutputType = {
    postId: bigint | null
    views: number | null
    uniques: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogPostDailyMinAggregateOutputType = {
    day: Date | null
    postId: bigint | null
    locale: string | null
    views: number | null
    uniques: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogPostDailyMaxAggregateOutputType = {
    day: Date | null
    postId: bigint | null
    locale: string | null
    views: number | null
    uniques: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogPostDailyCountAggregateOutputType = {
    day: number
    postId: number
    locale: number
    views: number
    uniques: number
    readCount: number
    readSeconds: number
    readSamples: number
    depth25: number
    depth50: number
    depth75: number
    depth100: number
    _all: number
  }


  export type BlogPostDailyAvgAggregateInputType = {
    postId?: true
    views?: true
    uniques?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogPostDailySumAggregateInputType = {
    postId?: true
    views?: true
    uniques?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogPostDailyMinAggregateInputType = {
    day?: true
    postId?: true
    locale?: true
    views?: true
    uniques?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogPostDailyMaxAggregateInputType = {
    day?: true
    postId?: true
    locale?: true
    views?: true
    uniques?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogPostDailyCountAggregateInputType = {
    day?: true
    postId?: true
    locale?: true
    views?: true
    uniques?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
    _all?: true
  }

  export type BlogPostDailyAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPostDaily to aggregate.
     */
    where?: BlogPostDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostDailies to fetch.
     */
    orderBy?: BlogPostDailyOrderByWithRelationInput | BlogPostDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogPostDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogPostDailies
    **/
    _count?: true | BlogPostDailyCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogPostDailyAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogPostDailySumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogPostDailyMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogPostDailyMaxAggregateInputType
  }

  export type GetBlogPostDailyAggregateType<T extends BlogPostDailyAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogPostDaily]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogPostDaily[P]>
      : GetScalarType<T[P], AggregateBlogPostDaily[P]>
  }




  export type BlogPostDailyGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogPostDailyWhereInput
    orderBy?: BlogPostDailyOrderByWithAggregationInput | BlogPostDailyOrderByWithAggregationInput[]
    by: BlogPostDailyScalarFieldEnum[] | BlogPostDailyScalarFieldEnum
    having?: BlogPostDailyScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogPostDailyCountAggregateInputType | true
    _avg?: BlogPostDailyAvgAggregateInputType
    _sum?: BlogPostDailySumAggregateInputType
    _min?: BlogPostDailyMinAggregateInputType
    _max?: BlogPostDailyMaxAggregateInputType
  }

  export type BlogPostDailyGroupByOutputType = {
    day: Date
    postId: bigint
    locale: string
    views: number
    uniques: number
    readCount: number
    readSeconds: bigint
    readSamples: number
    depth25: number
    depth50: number
    depth75: number
    depth100: number
    _count: BlogPostDailyCountAggregateOutputType | null
    _avg: BlogPostDailyAvgAggregateOutputType | null
    _sum: BlogPostDailySumAggregateOutputType | null
    _min: BlogPostDailyMinAggregateOutputType | null
    _max: BlogPostDailyMaxAggregateOutputType | null
  }

  type GetBlogPostDailyGroupByPayload<T extends BlogPostDailyGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogPostDailyGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogPostDailyGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogPostDailyGroupByOutputType[P]>
            : GetScalarType<T[P], BlogPostDailyGroupByOutputType[P]>
        }
      >
    >


  export type BlogPostDailySelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    day?: boolean
    postId?: boolean
    locale?: boolean
    views?: boolean
    uniques?: boolean
    readCount?: boolean
    readSeconds?: boolean
    readSamples?: boolean
    depth25?: boolean
    depth50?: boolean
    depth75?: boolean
    depth100?: boolean
  }, ExtArgs["result"]["blogPostDaily"]>



  export type BlogPostDailySelectScalar = {
    day?: boolean
    postId?: boolean
    locale?: boolean
    views?: boolean
    uniques?: boolean
    readCount?: boolean
    readSeconds?: boolean
    readSamples?: boolean
    depth25?: boolean
    depth50?: boolean
    depth75?: boolean
    depth100?: boolean
  }

  export type BlogPostDailyOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"day" | "postId" | "locale" | "views" | "uniques" | "readCount" | "readSeconds" | "readSamples" | "depth25" | "depth50" | "depth75" | "depth100", ExtArgs["result"]["blogPostDaily"]>

  export type $BlogPostDailyPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogPostDaily"
    objects: {}
    scalars: $Extensions.GetPayloadResult<{
      day: Date
      postId: bigint
      locale: string
      views: number
      uniques: number
      readCount: number
      readSeconds: bigint
      readSamples: number
      depth25: number
      depth50: number
      depth75: number
      depth100: number
    }, ExtArgs["result"]["blogPostDaily"]>
    composites: {}
  }

  type BlogPostDailyGetPayload<S extends boolean | null | undefined | BlogPostDailyDefaultArgs> = $Result.GetResult<Prisma.$BlogPostDailyPayload, S>

  type BlogPostDailyCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogPostDailyFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogPostDailyCountAggregateInputType | true
    }

  export interface BlogPostDailyDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogPostDaily'], meta: { name: 'BlogPostDaily' } }
    /**
     * Find zero or one BlogPostDaily that matches the filter.
     * @param {BlogPostDailyFindUniqueArgs} args - Arguments to find a BlogPostDaily
     * @example
     * // Get one BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogPostDailyFindUniqueArgs>(args: SelectSubset<T, BlogPostDailyFindUniqueArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogPostDaily that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogPostDailyFindUniqueOrThrowArgs} args - Arguments to find a BlogPostDaily
     * @example
     * // Get one BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogPostDailyFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogPostDailyFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPostDaily that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyFindFirstArgs} args - Arguments to find a BlogPostDaily
     * @example
     * // Get one BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogPostDailyFindFirstArgs>(args?: SelectSubset<T, BlogPostDailyFindFirstArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogPostDaily that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyFindFirstOrThrowArgs} args - Arguments to find a BlogPostDaily
     * @example
     * // Get one BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogPostDailyFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogPostDailyFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogPostDailies that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogPostDailies
     * const blogPostDailies = await prisma.blogPostDaily.findMany()
     * 
     * // Get first 10 BlogPostDailies
     * const blogPostDailies = await prisma.blogPostDaily.findMany({ take: 10 })
     * 
     * // Only select the `day`
     * const blogPostDailyWithDayOnly = await prisma.blogPostDaily.findMany({ select: { day: true } })
     * 
     */
    findMany<T extends BlogPostDailyFindManyArgs>(args?: SelectSubset<T, BlogPostDailyFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogPostDaily.
     * @param {BlogPostDailyCreateArgs} args - Arguments to create a BlogPostDaily.
     * @example
     * // Create one BlogPostDaily
     * const BlogPostDaily = await prisma.blogPostDaily.create({
     *   data: {
     *     // ... data to create a BlogPostDaily
     *   }
     * })
     * 
     */
    create<T extends BlogPostDailyCreateArgs>(args: SelectSubset<T, BlogPostDailyCreateArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogPostDailies.
     * @param {BlogPostDailyCreateManyArgs} args - Arguments to create many BlogPostDailies.
     * @example
     * // Create many BlogPostDailies
     * const blogPostDaily = await prisma.blogPostDaily.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogPostDailyCreateManyArgs>(args?: SelectSubset<T, BlogPostDailyCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogPostDaily.
     * @param {BlogPostDailyDeleteArgs} args - Arguments to delete one BlogPostDaily.
     * @example
     * // Delete one BlogPostDaily
     * const BlogPostDaily = await prisma.blogPostDaily.delete({
     *   where: {
     *     // ... filter to delete one BlogPostDaily
     *   }
     * })
     * 
     */
    delete<T extends BlogPostDailyDeleteArgs>(args: SelectSubset<T, BlogPostDailyDeleteArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogPostDaily.
     * @param {BlogPostDailyUpdateArgs} args - Arguments to update one BlogPostDaily.
     * @example
     * // Update one BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogPostDailyUpdateArgs>(args: SelectSubset<T, BlogPostDailyUpdateArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogPostDailies.
     * @param {BlogPostDailyDeleteManyArgs} args - Arguments to filter BlogPostDailies to delete.
     * @example
     * // Delete a few BlogPostDailies
     * const { count } = await prisma.blogPostDaily.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogPostDailyDeleteManyArgs>(args?: SelectSubset<T, BlogPostDailyDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogPostDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogPostDailies
     * const blogPostDaily = await prisma.blogPostDaily.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogPostDailyUpdateManyArgs>(args: SelectSubset<T, BlogPostDailyUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogPostDaily.
     * @param {BlogPostDailyUpsertArgs} args - Arguments to update or create a BlogPostDaily.
     * @example
     * // Update or create a BlogPostDaily
     * const blogPostDaily = await prisma.blogPostDaily.upsert({
     *   create: {
     *     // ... data to create a BlogPostDaily
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogPostDaily we want to update
     *   }
     * })
     */
    upsert<T extends BlogPostDailyUpsertArgs>(args: SelectSubset<T, BlogPostDailyUpsertArgs<ExtArgs>>): Prisma__BlogPostDailyClient<$Result.GetResult<Prisma.$BlogPostDailyPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogPostDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyCountArgs} args - Arguments to filter BlogPostDailies to count.
     * @example
     * // Count the number of BlogPostDailies
     * const count = await prisma.blogPostDaily.count({
     *   where: {
     *     // ... the filter for the BlogPostDailies we want to count
     *   }
     * })
    **/
    count<T extends BlogPostDailyCountArgs>(
      args?: Subset<T, BlogPostDailyCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogPostDailyCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogPostDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogPostDailyAggregateArgs>(args: Subset<T, BlogPostDailyAggregateArgs>): Prisma.PrismaPromise<GetBlogPostDailyAggregateType<T>>

    /**
     * Group by BlogPostDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogPostDailyGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogPostDailyGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogPostDailyGroupByArgs['orderBy'] }
        : { orderBy?: BlogPostDailyGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogPostDailyGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogPostDailyGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogPostDaily model
   */
  readonly fields: BlogPostDailyFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogPostDaily.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogPostDailyClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogPostDaily model
   */
  interface BlogPostDailyFieldRefs {
    readonly day: FieldRef<"BlogPostDaily", 'DateTime'>
    readonly postId: FieldRef<"BlogPostDaily", 'BigInt'>
    readonly locale: FieldRef<"BlogPostDaily", 'String'>
    readonly views: FieldRef<"BlogPostDaily", 'Int'>
    readonly uniques: FieldRef<"BlogPostDaily", 'Int'>
    readonly readCount: FieldRef<"BlogPostDaily", 'Int'>
    readonly readSeconds: FieldRef<"BlogPostDaily", 'BigInt'>
    readonly readSamples: FieldRef<"BlogPostDaily", 'Int'>
    readonly depth25: FieldRef<"BlogPostDaily", 'Int'>
    readonly depth50: FieldRef<"BlogPostDaily", 'Int'>
    readonly depth75: FieldRef<"BlogPostDaily", 'Int'>
    readonly depth100: FieldRef<"BlogPostDaily", 'Int'>
  }
    

  // Custom InputTypes
  /**
   * BlogPostDaily findUnique
   */
  export type BlogPostDailyFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogPostDaily to fetch.
     */
    where: BlogPostDailyWhereUniqueInput
  }

  /**
   * BlogPostDaily findUniqueOrThrow
   */
  export type BlogPostDailyFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogPostDaily to fetch.
     */
    where: BlogPostDailyWhereUniqueInput
  }

  /**
   * BlogPostDaily findFirst
   */
  export type BlogPostDailyFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogPostDaily to fetch.
     */
    where?: BlogPostDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostDailies to fetch.
     */
    orderBy?: BlogPostDailyOrderByWithRelationInput | BlogPostDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPostDailies.
     */
    cursor?: BlogPostDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostDailies.
     */
    distinct?: BlogPostDailyScalarFieldEnum | BlogPostDailyScalarFieldEnum[]
  }

  /**
   * BlogPostDaily findFirstOrThrow
   */
  export type BlogPostDailyFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogPostDaily to fetch.
     */
    where?: BlogPostDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostDailies to fetch.
     */
    orderBy?: BlogPostDailyOrderByWithRelationInput | BlogPostDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogPostDailies.
     */
    cursor?: BlogPostDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostDailies.
     */
    distinct?: BlogPostDailyScalarFieldEnum | BlogPostDailyScalarFieldEnum[]
  }

  /**
   * BlogPostDaily findMany
   */
  export type BlogPostDailyFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogPostDailies to fetch.
     */
    where?: BlogPostDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogPostDailies to fetch.
     */
    orderBy?: BlogPostDailyOrderByWithRelationInput | BlogPostDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogPostDailies.
     */
    cursor?: BlogPostDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogPostDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogPostDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogPostDailies.
     */
    distinct?: BlogPostDailyScalarFieldEnum | BlogPostDailyScalarFieldEnum[]
  }

  /**
   * BlogPostDaily create
   */
  export type BlogPostDailyCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * The data needed to create a BlogPostDaily.
     */
    data: XOR<BlogPostDailyCreateInput, BlogPostDailyUncheckedCreateInput>
  }

  /**
   * BlogPostDaily createMany
   */
  export type BlogPostDailyCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogPostDailies.
     */
    data: BlogPostDailyCreateManyInput | BlogPostDailyCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogPostDaily update
   */
  export type BlogPostDailyUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * The data needed to update a BlogPostDaily.
     */
    data: XOR<BlogPostDailyUpdateInput, BlogPostDailyUncheckedUpdateInput>
    /**
     * Choose, which BlogPostDaily to update.
     */
    where: BlogPostDailyWhereUniqueInput
  }

  /**
   * BlogPostDaily updateMany
   */
  export type BlogPostDailyUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogPostDailies.
     */
    data: XOR<BlogPostDailyUpdateManyMutationInput, BlogPostDailyUncheckedUpdateManyInput>
    /**
     * Filter which BlogPostDailies to update
     */
    where?: BlogPostDailyWhereInput
    /**
     * Limit how many BlogPostDailies to update.
     */
    limit?: number
  }

  /**
   * BlogPostDaily upsert
   */
  export type BlogPostDailyUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * The filter to search for the BlogPostDaily to update in case it exists.
     */
    where: BlogPostDailyWhereUniqueInput
    /**
     * In case the BlogPostDaily found by the `where` argument doesn't exist, create a new BlogPostDaily with this data.
     */
    create: XOR<BlogPostDailyCreateInput, BlogPostDailyUncheckedCreateInput>
    /**
     * In case the BlogPostDaily was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogPostDailyUpdateInput, BlogPostDailyUncheckedUpdateInput>
  }

  /**
   * BlogPostDaily delete
   */
  export type BlogPostDailyDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
    /**
     * Filter which BlogPostDaily to delete.
     */
    where: BlogPostDailyWhereUniqueInput
  }

  /**
   * BlogPostDaily deleteMany
   */
  export type BlogPostDailyDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogPostDailies to delete
     */
    where?: BlogPostDailyWhereInput
    /**
     * Limit how many BlogPostDailies to delete.
     */
    limit?: number
  }

  /**
   * BlogPostDaily without action
   */
  export type BlogPostDailyDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogPostDaily
     */
    select?: BlogPostDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogPostDaily
     */
    omit?: BlogPostDailyOmit<ExtArgs> | null
  }


  /**
   * Model BlogSiteDaily
   */

  export type AggregateBlogSiteDaily = {
    _count: BlogSiteDailyCountAggregateOutputType | null
    _avg: BlogSiteDailyAvgAggregateOutputType | null
    _sum: BlogSiteDailySumAggregateOutputType | null
    _min: BlogSiteDailyMinAggregateOutputType | null
    _max: BlogSiteDailyMaxAggregateOutputType | null
  }

  export type BlogSiteDailyAvgAggregateOutputType = {
    views: number | null
    uniques: number | null
    sessions: number | null
    engagedSessions: number | null
    adblock: number | null
    readCount: number | null
    readSeconds: number | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogSiteDailySumAggregateOutputType = {
    views: number | null
    uniques: number | null
    sessions: number | null
    engagedSessions: number | null
    adblock: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogSiteDailyMinAggregateOutputType = {
    day: Date | null
    views: number | null
    uniques: number | null
    sessions: number | null
    engagedSessions: number | null
    adblock: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogSiteDailyMaxAggregateOutputType = {
    day: Date | null
    views: number | null
    uniques: number | null
    sessions: number | null
    engagedSessions: number | null
    adblock: number | null
    readCount: number | null
    readSeconds: bigint | null
    readSamples: number | null
    depth25: number | null
    depth50: number | null
    depth75: number | null
    depth100: number | null
  }

  export type BlogSiteDailyCountAggregateOutputType = {
    day: number
    views: number
    uniques: number
    sessions: number
    engagedSessions: number
    adblock: number
    readCount: number
    readSeconds: number
    readSamples: number
    depth25: number
    depth50: number
    depth75: number
    depth100: number
    _all: number
  }


  export type BlogSiteDailyAvgAggregateInputType = {
    views?: true
    uniques?: true
    sessions?: true
    engagedSessions?: true
    adblock?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogSiteDailySumAggregateInputType = {
    views?: true
    uniques?: true
    sessions?: true
    engagedSessions?: true
    adblock?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogSiteDailyMinAggregateInputType = {
    day?: true
    views?: true
    uniques?: true
    sessions?: true
    engagedSessions?: true
    adblock?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogSiteDailyMaxAggregateInputType = {
    day?: true
    views?: true
    uniques?: true
    sessions?: true
    engagedSessions?: true
    adblock?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
  }

  export type BlogSiteDailyCountAggregateInputType = {
    day?: true
    views?: true
    uniques?: true
    sessions?: true
    engagedSessions?: true
    adblock?: true
    readCount?: true
    readSeconds?: true
    readSamples?: true
    depth25?: true
    depth50?: true
    depth75?: true
    depth100?: true
    _all?: true
  }

  export type BlogSiteDailyAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogSiteDaily to aggregate.
     */
    where?: BlogSiteDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSiteDailies to fetch.
     */
    orderBy?: BlogSiteDailyOrderByWithRelationInput | BlogSiteDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogSiteDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSiteDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSiteDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogSiteDailies
    **/
    _count?: true | BlogSiteDailyCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogSiteDailyAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogSiteDailySumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogSiteDailyMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogSiteDailyMaxAggregateInputType
  }

  export type GetBlogSiteDailyAggregateType<T extends BlogSiteDailyAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogSiteDaily]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogSiteDaily[P]>
      : GetScalarType<T[P], AggregateBlogSiteDaily[P]>
  }




  export type BlogSiteDailyGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogSiteDailyWhereInput
    orderBy?: BlogSiteDailyOrderByWithAggregationInput | BlogSiteDailyOrderByWithAggregationInput[]
    by: BlogSiteDailyScalarFieldEnum[] | BlogSiteDailyScalarFieldEnum
    having?: BlogSiteDailyScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogSiteDailyCountAggregateInputType | true
    _avg?: BlogSiteDailyAvgAggregateInputType
    _sum?: BlogSiteDailySumAggregateInputType
    _min?: BlogSiteDailyMinAggregateInputType
    _max?: BlogSiteDailyMaxAggregateInputType
  }

  export type BlogSiteDailyGroupByOutputType = {
    day: Date
    views: number
    uniques: number
    sessions: number
    engagedSessions: number
    adblock: number
    readCount: number
    readSeconds: bigint
    readSamples: number
    depth25: number
    depth50: number
    depth75: number
    depth100: number
    _count: BlogSiteDailyCountAggregateOutputType | null
    _avg: BlogSiteDailyAvgAggregateOutputType | null
    _sum: BlogSiteDailySumAggregateOutputType | null
    _min: BlogSiteDailyMinAggregateOutputType | null
    _max: BlogSiteDailyMaxAggregateOutputType | null
  }

  type GetBlogSiteDailyGroupByPayload<T extends BlogSiteDailyGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogSiteDailyGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogSiteDailyGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogSiteDailyGroupByOutputType[P]>
            : GetScalarType<T[P], BlogSiteDailyGroupByOutputType[P]>
        }
      >
    >


  export type BlogSiteDailySelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    day?: boolean
    views?: boolean
    uniques?: boolean
    sessions?: boolean
    engagedSessions?: boolean
    adblock?: boolean
    readCount?: boolean
    readSeconds?: boolean
    readSamples?: boolean
    depth25?: boolean
    depth50?: boolean
    depth75?: boolean
    depth100?: boolean
  }, ExtArgs["result"]["blogSiteDaily"]>



  export type BlogSiteDailySelectScalar = {
    day?: boolean
    views?: boolean
    uniques?: boolean
    sessions?: boolean
    engagedSessions?: boolean
    adblock?: boolean
    readCount?: boolean
    readSeconds?: boolean
    readSamples?: boolean
    depth25?: boolean
    depth50?: boolean
    depth75?: boolean
    depth100?: boolean
  }

  export type BlogSiteDailyOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"day" | "views" | "uniques" | "sessions" | "engagedSessions" | "adblock" | "readCount" | "readSeconds" | "readSamples" | "depth25" | "depth50" | "depth75" | "depth100", ExtArgs["result"]["blogSiteDaily"]>

  export type $BlogSiteDailyPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogSiteDaily"
    objects: {}
    scalars: $Extensions.GetPayloadResult<{
      day: Date
      views: number
      uniques: number
      sessions: number
      engagedSessions: number
      adblock: number
      readCount: number
      readSeconds: bigint
      readSamples: number
      depth25: number
      depth50: number
      depth75: number
      depth100: number
    }, ExtArgs["result"]["blogSiteDaily"]>
    composites: {}
  }

  type BlogSiteDailyGetPayload<S extends boolean | null | undefined | BlogSiteDailyDefaultArgs> = $Result.GetResult<Prisma.$BlogSiteDailyPayload, S>

  type BlogSiteDailyCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogSiteDailyFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogSiteDailyCountAggregateInputType | true
    }

  export interface BlogSiteDailyDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogSiteDaily'], meta: { name: 'BlogSiteDaily' } }
    /**
     * Find zero or one BlogSiteDaily that matches the filter.
     * @param {BlogSiteDailyFindUniqueArgs} args - Arguments to find a BlogSiteDaily
     * @example
     * // Get one BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogSiteDailyFindUniqueArgs>(args: SelectSubset<T, BlogSiteDailyFindUniqueArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogSiteDaily that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogSiteDailyFindUniqueOrThrowArgs} args - Arguments to find a BlogSiteDaily
     * @example
     * // Get one BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogSiteDailyFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogSiteDailyFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogSiteDaily that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyFindFirstArgs} args - Arguments to find a BlogSiteDaily
     * @example
     * // Get one BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogSiteDailyFindFirstArgs>(args?: SelectSubset<T, BlogSiteDailyFindFirstArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogSiteDaily that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyFindFirstOrThrowArgs} args - Arguments to find a BlogSiteDaily
     * @example
     * // Get one BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogSiteDailyFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogSiteDailyFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogSiteDailies that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogSiteDailies
     * const blogSiteDailies = await prisma.blogSiteDaily.findMany()
     * 
     * // Get first 10 BlogSiteDailies
     * const blogSiteDailies = await prisma.blogSiteDaily.findMany({ take: 10 })
     * 
     * // Only select the `day`
     * const blogSiteDailyWithDayOnly = await prisma.blogSiteDaily.findMany({ select: { day: true } })
     * 
     */
    findMany<T extends BlogSiteDailyFindManyArgs>(args?: SelectSubset<T, BlogSiteDailyFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogSiteDaily.
     * @param {BlogSiteDailyCreateArgs} args - Arguments to create a BlogSiteDaily.
     * @example
     * // Create one BlogSiteDaily
     * const BlogSiteDaily = await prisma.blogSiteDaily.create({
     *   data: {
     *     // ... data to create a BlogSiteDaily
     *   }
     * })
     * 
     */
    create<T extends BlogSiteDailyCreateArgs>(args: SelectSubset<T, BlogSiteDailyCreateArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogSiteDailies.
     * @param {BlogSiteDailyCreateManyArgs} args - Arguments to create many BlogSiteDailies.
     * @example
     * // Create many BlogSiteDailies
     * const blogSiteDaily = await prisma.blogSiteDaily.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogSiteDailyCreateManyArgs>(args?: SelectSubset<T, BlogSiteDailyCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogSiteDaily.
     * @param {BlogSiteDailyDeleteArgs} args - Arguments to delete one BlogSiteDaily.
     * @example
     * // Delete one BlogSiteDaily
     * const BlogSiteDaily = await prisma.blogSiteDaily.delete({
     *   where: {
     *     // ... filter to delete one BlogSiteDaily
     *   }
     * })
     * 
     */
    delete<T extends BlogSiteDailyDeleteArgs>(args: SelectSubset<T, BlogSiteDailyDeleteArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogSiteDaily.
     * @param {BlogSiteDailyUpdateArgs} args - Arguments to update one BlogSiteDaily.
     * @example
     * // Update one BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogSiteDailyUpdateArgs>(args: SelectSubset<T, BlogSiteDailyUpdateArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogSiteDailies.
     * @param {BlogSiteDailyDeleteManyArgs} args - Arguments to filter BlogSiteDailies to delete.
     * @example
     * // Delete a few BlogSiteDailies
     * const { count } = await prisma.blogSiteDaily.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogSiteDailyDeleteManyArgs>(args?: SelectSubset<T, BlogSiteDailyDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogSiteDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogSiteDailies
     * const blogSiteDaily = await prisma.blogSiteDaily.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogSiteDailyUpdateManyArgs>(args: SelectSubset<T, BlogSiteDailyUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogSiteDaily.
     * @param {BlogSiteDailyUpsertArgs} args - Arguments to update or create a BlogSiteDaily.
     * @example
     * // Update or create a BlogSiteDaily
     * const blogSiteDaily = await prisma.blogSiteDaily.upsert({
     *   create: {
     *     // ... data to create a BlogSiteDaily
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogSiteDaily we want to update
     *   }
     * })
     */
    upsert<T extends BlogSiteDailyUpsertArgs>(args: SelectSubset<T, BlogSiteDailyUpsertArgs<ExtArgs>>): Prisma__BlogSiteDailyClient<$Result.GetResult<Prisma.$BlogSiteDailyPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogSiteDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyCountArgs} args - Arguments to filter BlogSiteDailies to count.
     * @example
     * // Count the number of BlogSiteDailies
     * const count = await prisma.blogSiteDaily.count({
     *   where: {
     *     // ... the filter for the BlogSiteDailies we want to count
     *   }
     * })
    **/
    count<T extends BlogSiteDailyCountArgs>(
      args?: Subset<T, BlogSiteDailyCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogSiteDailyCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogSiteDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogSiteDailyAggregateArgs>(args: Subset<T, BlogSiteDailyAggregateArgs>): Prisma.PrismaPromise<GetBlogSiteDailyAggregateType<T>>

    /**
     * Group by BlogSiteDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogSiteDailyGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogSiteDailyGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogSiteDailyGroupByArgs['orderBy'] }
        : { orderBy?: BlogSiteDailyGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogSiteDailyGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogSiteDailyGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogSiteDaily model
   */
  readonly fields: BlogSiteDailyFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogSiteDaily.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogSiteDailyClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogSiteDaily model
   */
  interface BlogSiteDailyFieldRefs {
    readonly day: FieldRef<"BlogSiteDaily", 'DateTime'>
    readonly views: FieldRef<"BlogSiteDaily", 'Int'>
    readonly uniques: FieldRef<"BlogSiteDaily", 'Int'>
    readonly sessions: FieldRef<"BlogSiteDaily", 'Int'>
    readonly engagedSessions: FieldRef<"BlogSiteDaily", 'Int'>
    readonly adblock: FieldRef<"BlogSiteDaily", 'Int'>
    readonly readCount: FieldRef<"BlogSiteDaily", 'Int'>
    readonly readSeconds: FieldRef<"BlogSiteDaily", 'BigInt'>
    readonly readSamples: FieldRef<"BlogSiteDaily", 'Int'>
    readonly depth25: FieldRef<"BlogSiteDaily", 'Int'>
    readonly depth50: FieldRef<"BlogSiteDaily", 'Int'>
    readonly depth75: FieldRef<"BlogSiteDaily", 'Int'>
    readonly depth100: FieldRef<"BlogSiteDaily", 'Int'>
  }
    

  // Custom InputTypes
  /**
   * BlogSiteDaily findUnique
   */
  export type BlogSiteDailyFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogSiteDaily to fetch.
     */
    where: BlogSiteDailyWhereUniqueInput
  }

  /**
   * BlogSiteDaily findUniqueOrThrow
   */
  export type BlogSiteDailyFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogSiteDaily to fetch.
     */
    where: BlogSiteDailyWhereUniqueInput
  }

  /**
   * BlogSiteDaily findFirst
   */
  export type BlogSiteDailyFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogSiteDaily to fetch.
     */
    where?: BlogSiteDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSiteDailies to fetch.
     */
    orderBy?: BlogSiteDailyOrderByWithRelationInput | BlogSiteDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogSiteDailies.
     */
    cursor?: BlogSiteDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSiteDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSiteDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSiteDailies.
     */
    distinct?: BlogSiteDailyScalarFieldEnum | BlogSiteDailyScalarFieldEnum[]
  }

  /**
   * BlogSiteDaily findFirstOrThrow
   */
  export type BlogSiteDailyFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogSiteDaily to fetch.
     */
    where?: BlogSiteDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSiteDailies to fetch.
     */
    orderBy?: BlogSiteDailyOrderByWithRelationInput | BlogSiteDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogSiteDailies.
     */
    cursor?: BlogSiteDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSiteDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSiteDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSiteDailies.
     */
    distinct?: BlogSiteDailyScalarFieldEnum | BlogSiteDailyScalarFieldEnum[]
  }

  /**
   * BlogSiteDaily findMany
   */
  export type BlogSiteDailyFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogSiteDailies to fetch.
     */
    where?: BlogSiteDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogSiteDailies to fetch.
     */
    orderBy?: BlogSiteDailyOrderByWithRelationInput | BlogSiteDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogSiteDailies.
     */
    cursor?: BlogSiteDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogSiteDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogSiteDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogSiteDailies.
     */
    distinct?: BlogSiteDailyScalarFieldEnum | BlogSiteDailyScalarFieldEnum[]
  }

  /**
   * BlogSiteDaily create
   */
  export type BlogSiteDailyCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * The data needed to create a BlogSiteDaily.
     */
    data: XOR<BlogSiteDailyCreateInput, BlogSiteDailyUncheckedCreateInput>
  }

  /**
   * BlogSiteDaily createMany
   */
  export type BlogSiteDailyCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogSiteDailies.
     */
    data: BlogSiteDailyCreateManyInput | BlogSiteDailyCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogSiteDaily update
   */
  export type BlogSiteDailyUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * The data needed to update a BlogSiteDaily.
     */
    data: XOR<BlogSiteDailyUpdateInput, BlogSiteDailyUncheckedUpdateInput>
    /**
     * Choose, which BlogSiteDaily to update.
     */
    where: BlogSiteDailyWhereUniqueInput
  }

  /**
   * BlogSiteDaily updateMany
   */
  export type BlogSiteDailyUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogSiteDailies.
     */
    data: XOR<BlogSiteDailyUpdateManyMutationInput, BlogSiteDailyUncheckedUpdateManyInput>
    /**
     * Filter which BlogSiteDailies to update
     */
    where?: BlogSiteDailyWhereInput
    /**
     * Limit how many BlogSiteDailies to update.
     */
    limit?: number
  }

  /**
   * BlogSiteDaily upsert
   */
  export type BlogSiteDailyUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * The filter to search for the BlogSiteDaily to update in case it exists.
     */
    where: BlogSiteDailyWhereUniqueInput
    /**
     * In case the BlogSiteDaily found by the `where` argument doesn't exist, create a new BlogSiteDaily with this data.
     */
    create: XOR<BlogSiteDailyCreateInput, BlogSiteDailyUncheckedCreateInput>
    /**
     * In case the BlogSiteDaily was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogSiteDailyUpdateInput, BlogSiteDailyUncheckedUpdateInput>
  }

  /**
   * BlogSiteDaily delete
   */
  export type BlogSiteDailyDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
    /**
     * Filter which BlogSiteDaily to delete.
     */
    where: BlogSiteDailyWhereUniqueInput
  }

  /**
   * BlogSiteDaily deleteMany
   */
  export type BlogSiteDailyDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogSiteDailies to delete
     */
    where?: BlogSiteDailyWhereInput
    /**
     * Limit how many BlogSiteDailies to delete.
     */
    limit?: number
  }

  /**
   * BlogSiteDaily without action
   */
  export type BlogSiteDailyDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogSiteDaily
     */
    select?: BlogSiteDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogSiteDaily
     */
    omit?: BlogSiteDailyOmit<ExtArgs> | null
  }


  /**
   * Model BlogDimDaily
   */

  export type AggregateBlogDimDaily = {
    _count: BlogDimDailyCountAggregateOutputType | null
    _avg: BlogDimDailyAvgAggregateOutputType | null
    _sum: BlogDimDailySumAggregateOutputType | null
    _min: BlogDimDailyMinAggregateOutputType | null
    _max: BlogDimDailyMaxAggregateOutputType | null
  }

  export type BlogDimDailyAvgAggregateOutputType = {
    views: number | null
  }

  export type BlogDimDailySumAggregateOutputType = {
    views: number | null
  }

  export type BlogDimDailyMinAggregateOutputType = {
    day: Date | null
    dim: string | null
    value: string | null
    views: number | null
  }

  export type BlogDimDailyMaxAggregateOutputType = {
    day: Date | null
    dim: string | null
    value: string | null
    views: number | null
  }

  export type BlogDimDailyCountAggregateOutputType = {
    day: number
    dim: number
    value: number
    views: number
    _all: number
  }


  export type BlogDimDailyAvgAggregateInputType = {
    views?: true
  }

  export type BlogDimDailySumAggregateInputType = {
    views?: true
  }

  export type BlogDimDailyMinAggregateInputType = {
    day?: true
    dim?: true
    value?: true
    views?: true
  }

  export type BlogDimDailyMaxAggregateInputType = {
    day?: true
    dim?: true
    value?: true
    views?: true
  }

  export type BlogDimDailyCountAggregateInputType = {
    day?: true
    dim?: true
    value?: true
    views?: true
    _all?: true
  }

  export type BlogDimDailyAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogDimDaily to aggregate.
     */
    where?: BlogDimDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogDimDailies to fetch.
     */
    orderBy?: BlogDimDailyOrderByWithRelationInput | BlogDimDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogDimDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogDimDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogDimDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogDimDailies
    **/
    _count?: true | BlogDimDailyCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogDimDailyAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogDimDailySumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogDimDailyMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogDimDailyMaxAggregateInputType
  }

  export type GetBlogDimDailyAggregateType<T extends BlogDimDailyAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogDimDaily]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogDimDaily[P]>
      : GetScalarType<T[P], AggregateBlogDimDaily[P]>
  }




  export type BlogDimDailyGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogDimDailyWhereInput
    orderBy?: BlogDimDailyOrderByWithAggregationInput | BlogDimDailyOrderByWithAggregationInput[]
    by: BlogDimDailyScalarFieldEnum[] | BlogDimDailyScalarFieldEnum
    having?: BlogDimDailyScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogDimDailyCountAggregateInputType | true
    _avg?: BlogDimDailyAvgAggregateInputType
    _sum?: BlogDimDailySumAggregateInputType
    _min?: BlogDimDailyMinAggregateInputType
    _max?: BlogDimDailyMaxAggregateInputType
  }

  export type BlogDimDailyGroupByOutputType = {
    day: Date
    dim: string
    value: string
    views: number
    _count: BlogDimDailyCountAggregateOutputType | null
    _avg: BlogDimDailyAvgAggregateOutputType | null
    _sum: BlogDimDailySumAggregateOutputType | null
    _min: BlogDimDailyMinAggregateOutputType | null
    _max: BlogDimDailyMaxAggregateOutputType | null
  }

  type GetBlogDimDailyGroupByPayload<T extends BlogDimDailyGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogDimDailyGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogDimDailyGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogDimDailyGroupByOutputType[P]>
            : GetScalarType<T[P], BlogDimDailyGroupByOutputType[P]>
        }
      >
    >


  export type BlogDimDailySelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    day?: boolean
    dim?: boolean
    value?: boolean
    views?: boolean
  }, ExtArgs["result"]["blogDimDaily"]>



  export type BlogDimDailySelectScalar = {
    day?: boolean
    dim?: boolean
    value?: boolean
    views?: boolean
  }

  export type BlogDimDailyOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"day" | "dim" | "value" | "views", ExtArgs["result"]["blogDimDaily"]>

  export type $BlogDimDailyPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogDimDaily"
    objects: {}
    scalars: $Extensions.GetPayloadResult<{
      day: Date
      dim: string
      value: string
      views: number
    }, ExtArgs["result"]["blogDimDaily"]>
    composites: {}
  }

  type BlogDimDailyGetPayload<S extends boolean | null | undefined | BlogDimDailyDefaultArgs> = $Result.GetResult<Prisma.$BlogDimDailyPayload, S>

  type BlogDimDailyCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogDimDailyFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogDimDailyCountAggregateInputType | true
    }

  export interface BlogDimDailyDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogDimDaily'], meta: { name: 'BlogDimDaily' } }
    /**
     * Find zero or one BlogDimDaily that matches the filter.
     * @param {BlogDimDailyFindUniqueArgs} args - Arguments to find a BlogDimDaily
     * @example
     * // Get one BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogDimDailyFindUniqueArgs>(args: SelectSubset<T, BlogDimDailyFindUniqueArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogDimDaily that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogDimDailyFindUniqueOrThrowArgs} args - Arguments to find a BlogDimDaily
     * @example
     * // Get one BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogDimDailyFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogDimDailyFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogDimDaily that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyFindFirstArgs} args - Arguments to find a BlogDimDaily
     * @example
     * // Get one BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogDimDailyFindFirstArgs>(args?: SelectSubset<T, BlogDimDailyFindFirstArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogDimDaily that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyFindFirstOrThrowArgs} args - Arguments to find a BlogDimDaily
     * @example
     * // Get one BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogDimDailyFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogDimDailyFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogDimDailies that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogDimDailies
     * const blogDimDailies = await prisma.blogDimDaily.findMany()
     * 
     * // Get first 10 BlogDimDailies
     * const blogDimDailies = await prisma.blogDimDaily.findMany({ take: 10 })
     * 
     * // Only select the `day`
     * const blogDimDailyWithDayOnly = await prisma.blogDimDaily.findMany({ select: { day: true } })
     * 
     */
    findMany<T extends BlogDimDailyFindManyArgs>(args?: SelectSubset<T, BlogDimDailyFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogDimDaily.
     * @param {BlogDimDailyCreateArgs} args - Arguments to create a BlogDimDaily.
     * @example
     * // Create one BlogDimDaily
     * const BlogDimDaily = await prisma.blogDimDaily.create({
     *   data: {
     *     // ... data to create a BlogDimDaily
     *   }
     * })
     * 
     */
    create<T extends BlogDimDailyCreateArgs>(args: SelectSubset<T, BlogDimDailyCreateArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogDimDailies.
     * @param {BlogDimDailyCreateManyArgs} args - Arguments to create many BlogDimDailies.
     * @example
     * // Create many BlogDimDailies
     * const blogDimDaily = await prisma.blogDimDaily.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogDimDailyCreateManyArgs>(args?: SelectSubset<T, BlogDimDailyCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogDimDaily.
     * @param {BlogDimDailyDeleteArgs} args - Arguments to delete one BlogDimDaily.
     * @example
     * // Delete one BlogDimDaily
     * const BlogDimDaily = await prisma.blogDimDaily.delete({
     *   where: {
     *     // ... filter to delete one BlogDimDaily
     *   }
     * })
     * 
     */
    delete<T extends BlogDimDailyDeleteArgs>(args: SelectSubset<T, BlogDimDailyDeleteArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogDimDaily.
     * @param {BlogDimDailyUpdateArgs} args - Arguments to update one BlogDimDaily.
     * @example
     * // Update one BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogDimDailyUpdateArgs>(args: SelectSubset<T, BlogDimDailyUpdateArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogDimDailies.
     * @param {BlogDimDailyDeleteManyArgs} args - Arguments to filter BlogDimDailies to delete.
     * @example
     * // Delete a few BlogDimDailies
     * const { count } = await prisma.blogDimDaily.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogDimDailyDeleteManyArgs>(args?: SelectSubset<T, BlogDimDailyDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogDimDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogDimDailies
     * const blogDimDaily = await prisma.blogDimDaily.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogDimDailyUpdateManyArgs>(args: SelectSubset<T, BlogDimDailyUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogDimDaily.
     * @param {BlogDimDailyUpsertArgs} args - Arguments to update or create a BlogDimDaily.
     * @example
     * // Update or create a BlogDimDaily
     * const blogDimDaily = await prisma.blogDimDaily.upsert({
     *   create: {
     *     // ... data to create a BlogDimDaily
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogDimDaily we want to update
     *   }
     * })
     */
    upsert<T extends BlogDimDailyUpsertArgs>(args: SelectSubset<T, BlogDimDailyUpsertArgs<ExtArgs>>): Prisma__BlogDimDailyClient<$Result.GetResult<Prisma.$BlogDimDailyPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogDimDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyCountArgs} args - Arguments to filter BlogDimDailies to count.
     * @example
     * // Count the number of BlogDimDailies
     * const count = await prisma.blogDimDaily.count({
     *   where: {
     *     // ... the filter for the BlogDimDailies we want to count
     *   }
     * })
    **/
    count<T extends BlogDimDailyCountArgs>(
      args?: Subset<T, BlogDimDailyCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogDimDailyCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogDimDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogDimDailyAggregateArgs>(args: Subset<T, BlogDimDailyAggregateArgs>): Prisma.PrismaPromise<GetBlogDimDailyAggregateType<T>>

    /**
     * Group by BlogDimDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogDimDailyGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogDimDailyGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogDimDailyGroupByArgs['orderBy'] }
        : { orderBy?: BlogDimDailyGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogDimDailyGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogDimDailyGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogDimDaily model
   */
  readonly fields: BlogDimDailyFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogDimDaily.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogDimDailyClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogDimDaily model
   */
  interface BlogDimDailyFieldRefs {
    readonly day: FieldRef<"BlogDimDaily", 'DateTime'>
    readonly dim: FieldRef<"BlogDimDaily", 'String'>
    readonly value: FieldRef<"BlogDimDaily", 'String'>
    readonly views: FieldRef<"BlogDimDaily", 'Int'>
  }
    

  // Custom InputTypes
  /**
   * BlogDimDaily findUnique
   */
  export type BlogDimDailyFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogDimDaily to fetch.
     */
    where: BlogDimDailyWhereUniqueInput
  }

  /**
   * BlogDimDaily findUniqueOrThrow
   */
  export type BlogDimDailyFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogDimDaily to fetch.
     */
    where: BlogDimDailyWhereUniqueInput
  }

  /**
   * BlogDimDaily findFirst
   */
  export type BlogDimDailyFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogDimDaily to fetch.
     */
    where?: BlogDimDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogDimDailies to fetch.
     */
    orderBy?: BlogDimDailyOrderByWithRelationInput | BlogDimDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogDimDailies.
     */
    cursor?: BlogDimDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogDimDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogDimDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogDimDailies.
     */
    distinct?: BlogDimDailyScalarFieldEnum | BlogDimDailyScalarFieldEnum[]
  }

  /**
   * BlogDimDaily findFirstOrThrow
   */
  export type BlogDimDailyFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogDimDaily to fetch.
     */
    where?: BlogDimDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogDimDailies to fetch.
     */
    orderBy?: BlogDimDailyOrderByWithRelationInput | BlogDimDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogDimDailies.
     */
    cursor?: BlogDimDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogDimDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogDimDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogDimDailies.
     */
    distinct?: BlogDimDailyScalarFieldEnum | BlogDimDailyScalarFieldEnum[]
  }

  /**
   * BlogDimDaily findMany
   */
  export type BlogDimDailyFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogDimDailies to fetch.
     */
    where?: BlogDimDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogDimDailies to fetch.
     */
    orderBy?: BlogDimDailyOrderByWithRelationInput | BlogDimDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogDimDailies.
     */
    cursor?: BlogDimDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogDimDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogDimDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogDimDailies.
     */
    distinct?: BlogDimDailyScalarFieldEnum | BlogDimDailyScalarFieldEnum[]
  }

  /**
   * BlogDimDaily create
   */
  export type BlogDimDailyCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * The data needed to create a BlogDimDaily.
     */
    data: XOR<BlogDimDailyCreateInput, BlogDimDailyUncheckedCreateInput>
  }

  /**
   * BlogDimDaily createMany
   */
  export type BlogDimDailyCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogDimDailies.
     */
    data: BlogDimDailyCreateManyInput | BlogDimDailyCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogDimDaily update
   */
  export type BlogDimDailyUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * The data needed to update a BlogDimDaily.
     */
    data: XOR<BlogDimDailyUpdateInput, BlogDimDailyUncheckedUpdateInput>
    /**
     * Choose, which BlogDimDaily to update.
     */
    where: BlogDimDailyWhereUniqueInput
  }

  /**
   * BlogDimDaily updateMany
   */
  export type BlogDimDailyUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogDimDailies.
     */
    data: XOR<BlogDimDailyUpdateManyMutationInput, BlogDimDailyUncheckedUpdateManyInput>
    /**
     * Filter which BlogDimDailies to update
     */
    where?: BlogDimDailyWhereInput
    /**
     * Limit how many BlogDimDailies to update.
     */
    limit?: number
  }

  /**
   * BlogDimDaily upsert
   */
  export type BlogDimDailyUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * The filter to search for the BlogDimDaily to update in case it exists.
     */
    where: BlogDimDailyWhereUniqueInput
    /**
     * In case the BlogDimDaily found by the `where` argument doesn't exist, create a new BlogDimDaily with this data.
     */
    create: XOR<BlogDimDailyCreateInput, BlogDimDailyUncheckedCreateInput>
    /**
     * In case the BlogDimDaily was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogDimDailyUpdateInput, BlogDimDailyUncheckedUpdateInput>
  }

  /**
   * BlogDimDaily delete
   */
  export type BlogDimDailyDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
    /**
     * Filter which BlogDimDaily to delete.
     */
    where: BlogDimDailyWhereUniqueInput
  }

  /**
   * BlogDimDaily deleteMany
   */
  export type BlogDimDailyDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogDimDailies to delete
     */
    where?: BlogDimDailyWhereInput
    /**
     * Limit how many BlogDimDailies to delete.
     */
    limit?: number
  }

  /**
   * BlogDimDaily without action
   */
  export type BlogDimDailyDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogDimDaily
     */
    select?: BlogDimDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogDimDaily
     */
    omit?: BlogDimDailyOmit<ExtArgs> | null
  }


  /**
   * Model BlogAdDaily
   */

  export type AggregateBlogAdDaily = {
    _count: BlogAdDailyCountAggregateOutputType | null
    _avg: BlogAdDailyAvgAggregateOutputType | null
    _sum: BlogAdDailySumAggregateOutputType | null
    _min: BlogAdDailyMinAggregateOutputType | null
    _max: BlogAdDailyMaxAggregateOutputType | null
  }

  export type BlogAdDailyAvgAggregateOutputType = {
    slotId: number | null
    creativeId: number | null
    impressions: number | null
    clicks: number | null
  }

  export type BlogAdDailySumAggregateOutputType = {
    slotId: number | null
    creativeId: number | null
    impressions: number | null
    clicks: number | null
  }

  export type BlogAdDailyMinAggregateOutputType = {
    day: Date | null
    slotId: number | null
    creativeId: number | null
    impressions: number | null
    clicks: number | null
  }

  export type BlogAdDailyMaxAggregateOutputType = {
    day: Date | null
    slotId: number | null
    creativeId: number | null
    impressions: number | null
    clicks: number | null
  }

  export type BlogAdDailyCountAggregateOutputType = {
    day: number
    slotId: number
    creativeId: number
    impressions: number
    clicks: number
    _all: number
  }


  export type BlogAdDailyAvgAggregateInputType = {
    slotId?: true
    creativeId?: true
    impressions?: true
    clicks?: true
  }

  export type BlogAdDailySumAggregateInputType = {
    slotId?: true
    creativeId?: true
    impressions?: true
    clicks?: true
  }

  export type BlogAdDailyMinAggregateInputType = {
    day?: true
    slotId?: true
    creativeId?: true
    impressions?: true
    clicks?: true
  }

  export type BlogAdDailyMaxAggregateInputType = {
    day?: true
    slotId?: true
    creativeId?: true
    impressions?: true
    clicks?: true
  }

  export type BlogAdDailyCountAggregateInputType = {
    day?: true
    slotId?: true
    creativeId?: true
    impressions?: true
    clicks?: true
    _all?: true
  }

  export type BlogAdDailyAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdDaily to aggregate.
     */
    where?: BlogAdDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdDailies to fetch.
     */
    orderBy?: BlogAdDailyOrderByWithRelationInput | BlogAdDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: BlogAdDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned BlogAdDailies
    **/
    _count?: true | BlogAdDailyCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: BlogAdDailyAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: BlogAdDailySumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: BlogAdDailyMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: BlogAdDailyMaxAggregateInputType
  }

  export type GetBlogAdDailyAggregateType<T extends BlogAdDailyAggregateArgs> = {
        [P in keyof T & keyof AggregateBlogAdDaily]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateBlogAdDaily[P]>
      : GetScalarType<T[P], AggregateBlogAdDaily[P]>
  }




  export type BlogAdDailyGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: BlogAdDailyWhereInput
    orderBy?: BlogAdDailyOrderByWithAggregationInput | BlogAdDailyOrderByWithAggregationInput[]
    by: BlogAdDailyScalarFieldEnum[] | BlogAdDailyScalarFieldEnum
    having?: BlogAdDailyScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: BlogAdDailyCountAggregateInputType | true
    _avg?: BlogAdDailyAvgAggregateInputType
    _sum?: BlogAdDailySumAggregateInputType
    _min?: BlogAdDailyMinAggregateInputType
    _max?: BlogAdDailyMaxAggregateInputType
  }

  export type BlogAdDailyGroupByOutputType = {
    day: Date
    slotId: number
    creativeId: number
    impressions: number
    clicks: number
    _count: BlogAdDailyCountAggregateOutputType | null
    _avg: BlogAdDailyAvgAggregateOutputType | null
    _sum: BlogAdDailySumAggregateOutputType | null
    _min: BlogAdDailyMinAggregateOutputType | null
    _max: BlogAdDailyMaxAggregateOutputType | null
  }

  type GetBlogAdDailyGroupByPayload<T extends BlogAdDailyGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<BlogAdDailyGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof BlogAdDailyGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], BlogAdDailyGroupByOutputType[P]>
            : GetScalarType<T[P], BlogAdDailyGroupByOutputType[P]>
        }
      >
    >


  export type BlogAdDailySelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    day?: boolean
    slotId?: boolean
    creativeId?: boolean
    impressions?: boolean
    clicks?: boolean
  }, ExtArgs["result"]["blogAdDaily"]>



  export type BlogAdDailySelectScalar = {
    day?: boolean
    slotId?: boolean
    creativeId?: boolean
    impressions?: boolean
    clicks?: boolean
  }

  export type BlogAdDailyOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"day" | "slotId" | "creativeId" | "impressions" | "clicks", ExtArgs["result"]["blogAdDaily"]>

  export type $BlogAdDailyPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "BlogAdDaily"
    objects: {}
    scalars: $Extensions.GetPayloadResult<{
      day: Date
      slotId: number
      creativeId: number
      impressions: number
      clicks: number
    }, ExtArgs["result"]["blogAdDaily"]>
    composites: {}
  }

  type BlogAdDailyGetPayload<S extends boolean | null | undefined | BlogAdDailyDefaultArgs> = $Result.GetResult<Prisma.$BlogAdDailyPayload, S>

  type BlogAdDailyCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<BlogAdDailyFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: BlogAdDailyCountAggregateInputType | true
    }

  export interface BlogAdDailyDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['BlogAdDaily'], meta: { name: 'BlogAdDaily' } }
    /**
     * Find zero or one BlogAdDaily that matches the filter.
     * @param {BlogAdDailyFindUniqueArgs} args - Arguments to find a BlogAdDaily
     * @example
     * // Get one BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends BlogAdDailyFindUniqueArgs>(args: SelectSubset<T, BlogAdDailyFindUniqueArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one BlogAdDaily that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {BlogAdDailyFindUniqueOrThrowArgs} args - Arguments to find a BlogAdDaily
     * @example
     * // Get one BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends BlogAdDailyFindUniqueOrThrowArgs>(args: SelectSubset<T, BlogAdDailyFindUniqueOrThrowArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdDaily that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyFindFirstArgs} args - Arguments to find a BlogAdDaily
     * @example
     * // Get one BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends BlogAdDailyFindFirstArgs>(args?: SelectSubset<T, BlogAdDailyFindFirstArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first BlogAdDaily that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyFindFirstOrThrowArgs} args - Arguments to find a BlogAdDaily
     * @example
     * // Get one BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends BlogAdDailyFindFirstOrThrowArgs>(args?: SelectSubset<T, BlogAdDailyFindFirstOrThrowArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more BlogAdDailies that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all BlogAdDailies
     * const blogAdDailies = await prisma.blogAdDaily.findMany()
     * 
     * // Get first 10 BlogAdDailies
     * const blogAdDailies = await prisma.blogAdDaily.findMany({ take: 10 })
     * 
     * // Only select the `day`
     * const blogAdDailyWithDayOnly = await prisma.blogAdDaily.findMany({ select: { day: true } })
     * 
     */
    findMany<T extends BlogAdDailyFindManyArgs>(args?: SelectSubset<T, BlogAdDailyFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a BlogAdDaily.
     * @param {BlogAdDailyCreateArgs} args - Arguments to create a BlogAdDaily.
     * @example
     * // Create one BlogAdDaily
     * const BlogAdDaily = await prisma.blogAdDaily.create({
     *   data: {
     *     // ... data to create a BlogAdDaily
     *   }
     * })
     * 
     */
    create<T extends BlogAdDailyCreateArgs>(args: SelectSubset<T, BlogAdDailyCreateArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many BlogAdDailies.
     * @param {BlogAdDailyCreateManyArgs} args - Arguments to create many BlogAdDailies.
     * @example
     * // Create many BlogAdDailies
     * const blogAdDaily = await prisma.blogAdDaily.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends BlogAdDailyCreateManyArgs>(args?: SelectSubset<T, BlogAdDailyCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Delete a BlogAdDaily.
     * @param {BlogAdDailyDeleteArgs} args - Arguments to delete one BlogAdDaily.
     * @example
     * // Delete one BlogAdDaily
     * const BlogAdDaily = await prisma.blogAdDaily.delete({
     *   where: {
     *     // ... filter to delete one BlogAdDaily
     *   }
     * })
     * 
     */
    delete<T extends BlogAdDailyDeleteArgs>(args: SelectSubset<T, BlogAdDailyDeleteArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one BlogAdDaily.
     * @param {BlogAdDailyUpdateArgs} args - Arguments to update one BlogAdDaily.
     * @example
     * // Update one BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends BlogAdDailyUpdateArgs>(args: SelectSubset<T, BlogAdDailyUpdateArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more BlogAdDailies.
     * @param {BlogAdDailyDeleteManyArgs} args - Arguments to filter BlogAdDailies to delete.
     * @example
     * // Delete a few BlogAdDailies
     * const { count } = await prisma.blogAdDaily.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends BlogAdDailyDeleteManyArgs>(args?: SelectSubset<T, BlogAdDailyDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more BlogAdDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many BlogAdDailies
     * const blogAdDaily = await prisma.blogAdDaily.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends BlogAdDailyUpdateManyArgs>(args: SelectSubset<T, BlogAdDailyUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create or update one BlogAdDaily.
     * @param {BlogAdDailyUpsertArgs} args - Arguments to update or create a BlogAdDaily.
     * @example
     * // Update or create a BlogAdDaily
     * const blogAdDaily = await prisma.blogAdDaily.upsert({
     *   create: {
     *     // ... data to create a BlogAdDaily
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the BlogAdDaily we want to update
     *   }
     * })
     */
    upsert<T extends BlogAdDailyUpsertArgs>(args: SelectSubset<T, BlogAdDailyUpsertArgs<ExtArgs>>): Prisma__BlogAdDailyClient<$Result.GetResult<Prisma.$BlogAdDailyPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of BlogAdDailies.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyCountArgs} args - Arguments to filter BlogAdDailies to count.
     * @example
     * // Count the number of BlogAdDailies
     * const count = await prisma.blogAdDaily.count({
     *   where: {
     *     // ... the filter for the BlogAdDailies we want to count
     *   }
     * })
    **/
    count<T extends BlogAdDailyCountArgs>(
      args?: Subset<T, BlogAdDailyCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], BlogAdDailyCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a BlogAdDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends BlogAdDailyAggregateArgs>(args: Subset<T, BlogAdDailyAggregateArgs>): Prisma.PrismaPromise<GetBlogAdDailyAggregateType<T>>

    /**
     * Group by BlogAdDaily.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {BlogAdDailyGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends BlogAdDailyGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: BlogAdDailyGroupByArgs['orderBy'] }
        : { orderBy?: BlogAdDailyGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, BlogAdDailyGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetBlogAdDailyGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the BlogAdDaily model
   */
  readonly fields: BlogAdDailyFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for BlogAdDaily.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__BlogAdDailyClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the BlogAdDaily model
   */
  interface BlogAdDailyFieldRefs {
    readonly day: FieldRef<"BlogAdDaily", 'DateTime'>
    readonly slotId: FieldRef<"BlogAdDaily", 'Int'>
    readonly creativeId: FieldRef<"BlogAdDaily", 'Int'>
    readonly impressions: FieldRef<"BlogAdDaily", 'Int'>
    readonly clicks: FieldRef<"BlogAdDaily", 'Int'>
  }
    

  // Custom InputTypes
  /**
   * BlogAdDaily findUnique
   */
  export type BlogAdDailyFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogAdDaily to fetch.
     */
    where: BlogAdDailyWhereUniqueInput
  }

  /**
   * BlogAdDaily findUniqueOrThrow
   */
  export type BlogAdDailyFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogAdDaily to fetch.
     */
    where: BlogAdDailyWhereUniqueInput
  }

  /**
   * BlogAdDaily findFirst
   */
  export type BlogAdDailyFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogAdDaily to fetch.
     */
    where?: BlogAdDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdDailies to fetch.
     */
    orderBy?: BlogAdDailyOrderByWithRelationInput | BlogAdDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdDailies.
     */
    cursor?: BlogAdDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdDailies.
     */
    distinct?: BlogAdDailyScalarFieldEnum | BlogAdDailyScalarFieldEnum[]
  }

  /**
   * BlogAdDaily findFirstOrThrow
   */
  export type BlogAdDailyFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogAdDaily to fetch.
     */
    where?: BlogAdDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdDailies to fetch.
     */
    orderBy?: BlogAdDailyOrderByWithRelationInput | BlogAdDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for BlogAdDailies.
     */
    cursor?: BlogAdDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdDailies.
     */
    distinct?: BlogAdDailyScalarFieldEnum | BlogAdDailyScalarFieldEnum[]
  }

  /**
   * BlogAdDaily findMany
   */
  export type BlogAdDailyFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter, which BlogAdDailies to fetch.
     */
    where?: BlogAdDailyWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of BlogAdDailies to fetch.
     */
    orderBy?: BlogAdDailyOrderByWithRelationInput | BlogAdDailyOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing BlogAdDailies.
     */
    cursor?: BlogAdDailyWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` BlogAdDailies from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` BlogAdDailies.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of BlogAdDailies.
     */
    distinct?: BlogAdDailyScalarFieldEnum | BlogAdDailyScalarFieldEnum[]
  }

  /**
   * BlogAdDaily create
   */
  export type BlogAdDailyCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * The data needed to create a BlogAdDaily.
     */
    data: XOR<BlogAdDailyCreateInput, BlogAdDailyUncheckedCreateInput>
  }

  /**
   * BlogAdDaily createMany
   */
  export type BlogAdDailyCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many BlogAdDailies.
     */
    data: BlogAdDailyCreateManyInput | BlogAdDailyCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * BlogAdDaily update
   */
  export type BlogAdDailyUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * The data needed to update a BlogAdDaily.
     */
    data: XOR<BlogAdDailyUpdateInput, BlogAdDailyUncheckedUpdateInput>
    /**
     * Choose, which BlogAdDaily to update.
     */
    where: BlogAdDailyWhereUniqueInput
  }

  /**
   * BlogAdDaily updateMany
   */
  export type BlogAdDailyUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update BlogAdDailies.
     */
    data: XOR<BlogAdDailyUpdateManyMutationInput, BlogAdDailyUncheckedUpdateManyInput>
    /**
     * Filter which BlogAdDailies to update
     */
    where?: BlogAdDailyWhereInput
    /**
     * Limit how many BlogAdDailies to update.
     */
    limit?: number
  }

  /**
   * BlogAdDaily upsert
   */
  export type BlogAdDailyUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * The filter to search for the BlogAdDaily to update in case it exists.
     */
    where: BlogAdDailyWhereUniqueInput
    /**
     * In case the BlogAdDaily found by the `where` argument doesn't exist, create a new BlogAdDaily with this data.
     */
    create: XOR<BlogAdDailyCreateInput, BlogAdDailyUncheckedCreateInput>
    /**
     * In case the BlogAdDaily was found with the provided `where` argument, update it with this data.
     */
    update: XOR<BlogAdDailyUpdateInput, BlogAdDailyUncheckedUpdateInput>
  }

  /**
   * BlogAdDaily delete
   */
  export type BlogAdDailyDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
    /**
     * Filter which BlogAdDaily to delete.
     */
    where: BlogAdDailyWhereUniqueInput
  }

  /**
   * BlogAdDaily deleteMany
   */
  export type BlogAdDailyDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which BlogAdDailies to delete
     */
    where?: BlogAdDailyWhereInput
    /**
     * Limit how many BlogAdDailies to delete.
     */
    limit?: number
  }

  /**
   * BlogAdDaily without action
   */
  export type BlogAdDailyDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the BlogAdDaily
     */
    select?: BlogAdDailySelect<ExtArgs> | null
    /**
     * Omit specific fields from the BlogAdDaily
     */
    omit?: BlogAdDailyOmit<ExtArgs> | null
  }


  /**
   * Enums
   */

  export const TransactionIsolationLevel: {
    ReadUncommitted: 'ReadUncommitted',
    ReadCommitted: 'ReadCommitted',
    RepeatableRead: 'RepeatableRead',
    Serializable: 'Serializable'
  };

  export type TransactionIsolationLevel = (typeof TransactionIsolationLevel)[keyof typeof TransactionIsolationLevel]


  export const BlogCategoryScalarFieldEnum: {
    id: 'id',
    slug: 'slug',
    nameEn: 'nameEn',
    nameAr: 'nameAr',
    descriptionEn: 'descriptionEn',
    descriptionAr: 'descriptionAr',
    sortOrder: 'sortOrder',
    postsCount: 'postsCount',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    deletedAt: 'deletedAt'
  };

  export type BlogCategoryScalarFieldEnum = (typeof BlogCategoryScalarFieldEnum)[keyof typeof BlogCategoryScalarFieldEnum]


  export const BlogPostScalarFieldEnum: {
    id: 'id',
    categoryId: 'categoryId',
    status: 'status',
    featured: 'featured',
    coverUrl: 'coverUrl',
    coverWidth: 'coverWidth',
    coverHeight: 'coverHeight',
    authorUserId: 'authorUserId',
    authorName: 'authorName',
    publishedAt: 'publishedAt',
    version: 'version',
    viewsTotal: 'viewsTotal',
    createdBy: 'createdBy',
    updatedBy: 'updatedBy',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    deletedAt: 'deletedAt'
  };

  export type BlogPostScalarFieldEnum = (typeof BlogPostScalarFieldEnum)[keyof typeof BlogPostScalarFieldEnum]


  export const BlogPostTranslationScalarFieldEnum: {
    id: 'id',
    postId: 'postId',
    locale: 'locale',
    slug: 'slug',
    title: 'title',
    excerpt: 'excerpt',
    metaTitle: 'metaTitle',
    metaDescription: 'metaDescription',
    coverAlt: 'coverAlt',
    contentJson: 'contentJson',
    contentHtml: 'contentHtml',
    faqJson: 'faqJson',
    tocJson: 'tocJson',
    wordCount: 'wordCount',
    readingMinutes: 'readingMinutes',
    status: 'status',
    publishedAt: 'publishedAt',
    categoryId: 'categoryId',
    updatedAt: 'updatedAt'
  };

  export type BlogPostTranslationScalarFieldEnum = (typeof BlogPostTranslationScalarFieldEnum)[keyof typeof BlogPostTranslationScalarFieldEnum]


  export const BlogSlugRedirectScalarFieldEnum: {
    locale: 'locale',
    oldSlug: 'oldSlug',
    postId: 'postId',
    createdAt: 'createdAt'
  };

  export type BlogSlugRedirectScalarFieldEnum = (typeof BlogSlugRedirectScalarFieldEnum)[keyof typeof BlogSlugRedirectScalarFieldEnum]


  export const BlogAdSlotScalarFieldEnum: {
    id: 'id',
    slotKey: 'slotKey',
    provider: 'provider',
    adsenseSlotId: 'adsenseSlotId',
    updatedBy: 'updatedBy',
    updatedAt: 'updatedAt'
  };

  export type BlogAdSlotScalarFieldEnum = (typeof BlogAdSlotScalarFieldEnum)[keyof typeof BlogAdSlotScalarFieldEnum]


  export const BlogAdCreativeScalarFieldEnum: {
    id: 'id',
    slotId: 'slotId',
    name: 'name',
    imageUrl: 'imageUrl',
    mobileImageUrl: 'mobileImageUrl',
    linkUrl: 'linkUrl',
    alt: 'alt',
    weight: 'weight',
    startsAt: 'startsAt',
    endsAt: 'endsAt',
    active: 'active',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    deletedAt: 'deletedAt'
  };

  export type BlogAdCreativeScalarFieldEnum = (typeof BlogAdCreativeScalarFieldEnum)[keyof typeof BlogAdCreativeScalarFieldEnum]


  export const BlogPostDailyScalarFieldEnum: {
    day: 'day',
    postId: 'postId',
    locale: 'locale',
    views: 'views',
    uniques: 'uniques',
    readCount: 'readCount',
    readSeconds: 'readSeconds',
    readSamples: 'readSamples',
    depth25: 'depth25',
    depth50: 'depth50',
    depth75: 'depth75',
    depth100: 'depth100'
  };

  export type BlogPostDailyScalarFieldEnum = (typeof BlogPostDailyScalarFieldEnum)[keyof typeof BlogPostDailyScalarFieldEnum]


  export const BlogSiteDailyScalarFieldEnum: {
    day: 'day',
    views: 'views',
    uniques: 'uniques',
    sessions: 'sessions',
    engagedSessions: 'engagedSessions',
    adblock: 'adblock',
    readCount: 'readCount',
    readSeconds: 'readSeconds',
    readSamples: 'readSamples',
    depth25: 'depth25',
    depth50: 'depth50',
    depth75: 'depth75',
    depth100: 'depth100'
  };

  export type BlogSiteDailyScalarFieldEnum = (typeof BlogSiteDailyScalarFieldEnum)[keyof typeof BlogSiteDailyScalarFieldEnum]


  export const BlogDimDailyScalarFieldEnum: {
    day: 'day',
    dim: 'dim',
    value: 'value',
    views: 'views'
  };

  export type BlogDimDailyScalarFieldEnum = (typeof BlogDimDailyScalarFieldEnum)[keyof typeof BlogDimDailyScalarFieldEnum]


  export const BlogAdDailyScalarFieldEnum: {
    day: 'day',
    slotId: 'slotId',
    creativeId: 'creativeId',
    impressions: 'impressions',
    clicks: 'clicks'
  };

  export type BlogAdDailyScalarFieldEnum = (typeof BlogAdDailyScalarFieldEnum)[keyof typeof BlogAdDailyScalarFieldEnum]


  export const SortOrder: {
    asc: 'asc',
    desc: 'desc'
  };

  export type SortOrder = (typeof SortOrder)[keyof typeof SortOrder]


  export const NullsOrder: {
    first: 'first',
    last: 'last'
  };

  export type NullsOrder = (typeof NullsOrder)[keyof typeof NullsOrder]


  export const BlogCategoryOrderByRelevanceFieldEnum: {
    slug: 'slug',
    nameEn: 'nameEn',
    nameAr: 'nameAr',
    descriptionEn: 'descriptionEn',
    descriptionAr: 'descriptionAr'
  };

  export type BlogCategoryOrderByRelevanceFieldEnum = (typeof BlogCategoryOrderByRelevanceFieldEnum)[keyof typeof BlogCategoryOrderByRelevanceFieldEnum]


  export const BlogPostOrderByRelevanceFieldEnum: {
    coverUrl: 'coverUrl',
    authorName: 'authorName'
  };

  export type BlogPostOrderByRelevanceFieldEnum = (typeof BlogPostOrderByRelevanceFieldEnum)[keyof typeof BlogPostOrderByRelevanceFieldEnum]


  export const BlogPostTranslationOrderByRelevanceFieldEnum: {
    locale: 'locale',
    slug: 'slug',
    title: 'title',
    excerpt: 'excerpt',
    metaTitle: 'metaTitle',
    metaDescription: 'metaDescription',
    coverAlt: 'coverAlt',
    contentJson: 'contentJson',
    contentHtml: 'contentHtml',
    faqJson: 'faqJson',
    tocJson: 'tocJson'
  };

  export type BlogPostTranslationOrderByRelevanceFieldEnum = (typeof BlogPostTranslationOrderByRelevanceFieldEnum)[keyof typeof BlogPostTranslationOrderByRelevanceFieldEnum]


  export const BlogSlugRedirectOrderByRelevanceFieldEnum: {
    locale: 'locale',
    oldSlug: 'oldSlug'
  };

  export type BlogSlugRedirectOrderByRelevanceFieldEnum = (typeof BlogSlugRedirectOrderByRelevanceFieldEnum)[keyof typeof BlogSlugRedirectOrderByRelevanceFieldEnum]


  export const BlogAdSlotOrderByRelevanceFieldEnum: {
    slotKey: 'slotKey',
    adsenseSlotId: 'adsenseSlotId'
  };

  export type BlogAdSlotOrderByRelevanceFieldEnum = (typeof BlogAdSlotOrderByRelevanceFieldEnum)[keyof typeof BlogAdSlotOrderByRelevanceFieldEnum]


  export const BlogAdCreativeOrderByRelevanceFieldEnum: {
    name: 'name',
    imageUrl: 'imageUrl',
    mobileImageUrl: 'mobileImageUrl',
    linkUrl: 'linkUrl',
    alt: 'alt'
  };

  export type BlogAdCreativeOrderByRelevanceFieldEnum = (typeof BlogAdCreativeOrderByRelevanceFieldEnum)[keyof typeof BlogAdCreativeOrderByRelevanceFieldEnum]


  export const BlogPostDailyOrderByRelevanceFieldEnum: {
    locale: 'locale'
  };

  export type BlogPostDailyOrderByRelevanceFieldEnum = (typeof BlogPostDailyOrderByRelevanceFieldEnum)[keyof typeof BlogPostDailyOrderByRelevanceFieldEnum]


  export const BlogDimDailyOrderByRelevanceFieldEnum: {
    dim: 'dim',
    value: 'value'
  };

  export type BlogDimDailyOrderByRelevanceFieldEnum = (typeof BlogDimDailyOrderByRelevanceFieldEnum)[keyof typeof BlogDimDailyOrderByRelevanceFieldEnum]


  /**
   * Field references
   */


  /**
   * Reference to a field of type 'Int'
   */
  export type IntFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Int'>
    


  /**
   * Reference to a field of type 'String'
   */
  export type StringFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'String'>
    


  /**
   * Reference to a field of type 'DateTime'
   */
  export type DateTimeFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'DateTime'>
    


  /**
   * Reference to a field of type 'BigInt'
   */
  export type BigIntFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'BigInt'>
    


  /**
   * Reference to a field of type 'BlogPostStatus'
   */
  export type EnumBlogPostStatusFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'BlogPostStatus'>
    


  /**
   * Reference to a field of type 'Boolean'
   */
  export type BooleanFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Boolean'>
    


  /**
   * Reference to a field of type 'BlogAdProvider'
   */
  export type EnumBlogAdProviderFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'BlogAdProvider'>
    


  /**
   * Reference to a field of type 'Float'
   */
  export type FloatFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Float'>
    
  /**
   * Deep Input Types
   */


  export type BlogCategoryWhereInput = {
    AND?: BlogCategoryWhereInput | BlogCategoryWhereInput[]
    OR?: BlogCategoryWhereInput[]
    NOT?: BlogCategoryWhereInput | BlogCategoryWhereInput[]
    id?: IntFilter<"BlogCategory"> | number
    slug?: StringFilter<"BlogCategory"> | string
    nameEn?: StringFilter<"BlogCategory"> | string
    nameAr?: StringFilter<"BlogCategory"> | string
    descriptionEn?: StringNullableFilter<"BlogCategory"> | string | null
    descriptionAr?: StringNullableFilter<"BlogCategory"> | string | null
    sortOrder?: IntFilter<"BlogCategory"> | number
    postsCount?: IntFilter<"BlogCategory"> | number
    createdAt?: DateTimeFilter<"BlogCategory"> | Date | string
    updatedAt?: DateTimeFilter<"BlogCategory"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogCategory"> | Date | string | null
    posts?: BlogPostListRelationFilter
  }

  export type BlogCategoryOrderByWithRelationInput = {
    id?: SortOrder
    slug?: SortOrder
    nameEn?: SortOrder
    nameAr?: SortOrder
    descriptionEn?: SortOrderInput | SortOrder
    descriptionAr?: SortOrderInput | SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    posts?: BlogPostOrderByRelationAggregateInput
    _relevance?: BlogCategoryOrderByRelevanceInput
  }

  export type BlogCategoryWhereUniqueInput = Prisma.AtLeast<{
    id?: number
    slug?: string
    AND?: BlogCategoryWhereInput | BlogCategoryWhereInput[]
    OR?: BlogCategoryWhereInput[]
    NOT?: BlogCategoryWhereInput | BlogCategoryWhereInput[]
    nameEn?: StringFilter<"BlogCategory"> | string
    nameAr?: StringFilter<"BlogCategory"> | string
    descriptionEn?: StringNullableFilter<"BlogCategory"> | string | null
    descriptionAr?: StringNullableFilter<"BlogCategory"> | string | null
    sortOrder?: IntFilter<"BlogCategory"> | number
    postsCount?: IntFilter<"BlogCategory"> | number
    createdAt?: DateTimeFilter<"BlogCategory"> | Date | string
    updatedAt?: DateTimeFilter<"BlogCategory"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogCategory"> | Date | string | null
    posts?: BlogPostListRelationFilter
  }, "id" | "slug">

  export type BlogCategoryOrderByWithAggregationInput = {
    id?: SortOrder
    slug?: SortOrder
    nameEn?: SortOrder
    nameAr?: SortOrder
    descriptionEn?: SortOrderInput | SortOrder
    descriptionAr?: SortOrderInput | SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    _count?: BlogCategoryCountOrderByAggregateInput
    _avg?: BlogCategoryAvgOrderByAggregateInput
    _max?: BlogCategoryMaxOrderByAggregateInput
    _min?: BlogCategoryMinOrderByAggregateInput
    _sum?: BlogCategorySumOrderByAggregateInput
  }

  export type BlogCategoryScalarWhereWithAggregatesInput = {
    AND?: BlogCategoryScalarWhereWithAggregatesInput | BlogCategoryScalarWhereWithAggregatesInput[]
    OR?: BlogCategoryScalarWhereWithAggregatesInput[]
    NOT?: BlogCategoryScalarWhereWithAggregatesInput | BlogCategoryScalarWhereWithAggregatesInput[]
    id?: IntWithAggregatesFilter<"BlogCategory"> | number
    slug?: StringWithAggregatesFilter<"BlogCategory"> | string
    nameEn?: StringWithAggregatesFilter<"BlogCategory"> | string
    nameAr?: StringWithAggregatesFilter<"BlogCategory"> | string
    descriptionEn?: StringNullableWithAggregatesFilter<"BlogCategory"> | string | null
    descriptionAr?: StringNullableWithAggregatesFilter<"BlogCategory"> | string | null
    sortOrder?: IntWithAggregatesFilter<"BlogCategory"> | number
    postsCount?: IntWithAggregatesFilter<"BlogCategory"> | number
    createdAt?: DateTimeWithAggregatesFilter<"BlogCategory"> | Date | string
    updatedAt?: DateTimeWithAggregatesFilter<"BlogCategory"> | Date | string
    deletedAt?: DateTimeNullableWithAggregatesFilter<"BlogCategory"> | Date | string | null
  }

  export type BlogPostWhereInput = {
    AND?: BlogPostWhereInput | BlogPostWhereInput[]
    OR?: BlogPostWhereInput[]
    NOT?: BlogPostWhereInput | BlogPostWhereInput[]
    id?: BigIntFilter<"BlogPost"> | bigint | number
    categoryId?: IntNullableFilter<"BlogPost"> | number | null
    status?: EnumBlogPostStatusFilter<"BlogPost"> | $Enums.BlogPostStatus
    featured?: BoolFilter<"BlogPost"> | boolean
    coverUrl?: StringNullableFilter<"BlogPost"> | string | null
    coverWidth?: IntNullableFilter<"BlogPost"> | number | null
    coverHeight?: IntNullableFilter<"BlogPost"> | number | null
    authorUserId?: BigIntFilter<"BlogPost"> | bigint | number
    authorName?: StringFilter<"BlogPost"> | string
    publishedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
    version?: IntFilter<"BlogPost"> | number
    viewsTotal?: BigIntFilter<"BlogPost"> | bigint | number
    createdBy?: BigIntFilter<"BlogPost"> | bigint | number
    updatedBy?: BigIntFilter<"BlogPost"> | bigint | number
    createdAt?: DateTimeFilter<"BlogPost"> | Date | string
    updatedAt?: DateTimeFilter<"BlogPost"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
    category?: XOR<BlogCategoryNullableScalarRelationFilter, BlogCategoryWhereInput> | null
    translations?: BlogPostTranslationListRelationFilter
    redirects?: BlogSlugRedirectListRelationFilter
  }

  export type BlogPostOrderByWithRelationInput = {
    id?: SortOrder
    categoryId?: SortOrderInput | SortOrder
    status?: SortOrder
    featured?: SortOrder
    coverUrl?: SortOrderInput | SortOrder
    coverWidth?: SortOrderInput | SortOrder
    coverHeight?: SortOrderInput | SortOrder
    authorUserId?: SortOrder
    authorName?: SortOrder
    publishedAt?: SortOrderInput | SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    category?: BlogCategoryOrderByWithRelationInput
    translations?: BlogPostTranslationOrderByRelationAggregateInput
    redirects?: BlogSlugRedirectOrderByRelationAggregateInput
    _relevance?: BlogPostOrderByRelevanceInput
  }

  export type BlogPostWhereUniqueInput = Prisma.AtLeast<{
    id?: bigint | number
    AND?: BlogPostWhereInput | BlogPostWhereInput[]
    OR?: BlogPostWhereInput[]
    NOT?: BlogPostWhereInput | BlogPostWhereInput[]
    categoryId?: IntNullableFilter<"BlogPost"> | number | null
    status?: EnumBlogPostStatusFilter<"BlogPost"> | $Enums.BlogPostStatus
    featured?: BoolFilter<"BlogPost"> | boolean
    coverUrl?: StringNullableFilter<"BlogPost"> | string | null
    coverWidth?: IntNullableFilter<"BlogPost"> | number | null
    coverHeight?: IntNullableFilter<"BlogPost"> | number | null
    authorUserId?: BigIntFilter<"BlogPost"> | bigint | number
    authorName?: StringFilter<"BlogPost"> | string
    publishedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
    version?: IntFilter<"BlogPost"> | number
    viewsTotal?: BigIntFilter<"BlogPost"> | bigint | number
    createdBy?: BigIntFilter<"BlogPost"> | bigint | number
    updatedBy?: BigIntFilter<"BlogPost"> | bigint | number
    createdAt?: DateTimeFilter<"BlogPost"> | Date | string
    updatedAt?: DateTimeFilter<"BlogPost"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
    category?: XOR<BlogCategoryNullableScalarRelationFilter, BlogCategoryWhereInput> | null
    translations?: BlogPostTranslationListRelationFilter
    redirects?: BlogSlugRedirectListRelationFilter
  }, "id">

  export type BlogPostOrderByWithAggregationInput = {
    id?: SortOrder
    categoryId?: SortOrderInput | SortOrder
    status?: SortOrder
    featured?: SortOrder
    coverUrl?: SortOrderInput | SortOrder
    coverWidth?: SortOrderInput | SortOrder
    coverHeight?: SortOrderInput | SortOrder
    authorUserId?: SortOrder
    authorName?: SortOrder
    publishedAt?: SortOrderInput | SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    _count?: BlogPostCountOrderByAggregateInput
    _avg?: BlogPostAvgOrderByAggregateInput
    _max?: BlogPostMaxOrderByAggregateInput
    _min?: BlogPostMinOrderByAggregateInput
    _sum?: BlogPostSumOrderByAggregateInput
  }

  export type BlogPostScalarWhereWithAggregatesInput = {
    AND?: BlogPostScalarWhereWithAggregatesInput | BlogPostScalarWhereWithAggregatesInput[]
    OR?: BlogPostScalarWhereWithAggregatesInput[]
    NOT?: BlogPostScalarWhereWithAggregatesInput | BlogPostScalarWhereWithAggregatesInput[]
    id?: BigIntWithAggregatesFilter<"BlogPost"> | bigint | number
    categoryId?: IntNullableWithAggregatesFilter<"BlogPost"> | number | null
    status?: EnumBlogPostStatusWithAggregatesFilter<"BlogPost"> | $Enums.BlogPostStatus
    featured?: BoolWithAggregatesFilter<"BlogPost"> | boolean
    coverUrl?: StringNullableWithAggregatesFilter<"BlogPost"> | string | null
    coverWidth?: IntNullableWithAggregatesFilter<"BlogPost"> | number | null
    coverHeight?: IntNullableWithAggregatesFilter<"BlogPost"> | number | null
    authorUserId?: BigIntWithAggregatesFilter<"BlogPost"> | bigint | number
    authorName?: StringWithAggregatesFilter<"BlogPost"> | string
    publishedAt?: DateTimeNullableWithAggregatesFilter<"BlogPost"> | Date | string | null
    version?: IntWithAggregatesFilter<"BlogPost"> | number
    viewsTotal?: BigIntWithAggregatesFilter<"BlogPost"> | bigint | number
    createdBy?: BigIntWithAggregatesFilter<"BlogPost"> | bigint | number
    updatedBy?: BigIntWithAggregatesFilter<"BlogPost"> | bigint | number
    createdAt?: DateTimeWithAggregatesFilter<"BlogPost"> | Date | string
    updatedAt?: DateTimeWithAggregatesFilter<"BlogPost"> | Date | string
    deletedAt?: DateTimeNullableWithAggregatesFilter<"BlogPost"> | Date | string | null
  }

  export type BlogPostTranslationWhereInput = {
    AND?: BlogPostTranslationWhereInput | BlogPostTranslationWhereInput[]
    OR?: BlogPostTranslationWhereInput[]
    NOT?: BlogPostTranslationWhereInput | BlogPostTranslationWhereInput[]
    id?: BigIntFilter<"BlogPostTranslation"> | bigint | number
    postId?: BigIntFilter<"BlogPostTranslation"> | bigint | number
    locale?: StringFilter<"BlogPostTranslation"> | string
    slug?: StringFilter<"BlogPostTranslation"> | string
    title?: StringFilter<"BlogPostTranslation"> | string
    excerpt?: StringFilter<"BlogPostTranslation"> | string
    metaTitle?: StringNullableFilter<"BlogPostTranslation"> | string | null
    metaDescription?: StringNullableFilter<"BlogPostTranslation"> | string | null
    coverAlt?: StringNullableFilter<"BlogPostTranslation"> | string | null
    contentJson?: StringFilter<"BlogPostTranslation"> | string
    contentHtml?: StringFilter<"BlogPostTranslation"> | string
    faqJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    tocJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    wordCount?: IntFilter<"BlogPostTranslation"> | number
    readingMinutes?: IntFilter<"BlogPostTranslation"> | number
    status?: EnumBlogPostStatusFilter<"BlogPostTranslation"> | $Enums.BlogPostStatus
    publishedAt?: DateTimeNullableFilter<"BlogPostTranslation"> | Date | string | null
    categoryId?: IntNullableFilter<"BlogPostTranslation"> | number | null
    updatedAt?: DateTimeFilter<"BlogPostTranslation"> | Date | string
    post?: XOR<BlogPostScalarRelationFilter, BlogPostWhereInput>
  }

  export type BlogPostTranslationOrderByWithRelationInput = {
    id?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    slug?: SortOrder
    title?: SortOrder
    excerpt?: SortOrder
    metaTitle?: SortOrderInput | SortOrder
    metaDescription?: SortOrderInput | SortOrder
    coverAlt?: SortOrderInput | SortOrder
    contentJson?: SortOrder
    contentHtml?: SortOrder
    faqJson?: SortOrderInput | SortOrder
    tocJson?: SortOrderInput | SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    status?: SortOrder
    publishedAt?: SortOrderInput | SortOrder
    categoryId?: SortOrderInput | SortOrder
    updatedAt?: SortOrder
    post?: BlogPostOrderByWithRelationInput
    _relevance?: BlogPostTranslationOrderByRelevanceInput
  }

  export type BlogPostTranslationWhereUniqueInput = Prisma.AtLeast<{
    id?: bigint | number
    locale_slug?: BlogPostTranslationLocaleSlugCompoundUniqueInput
    postId_locale?: BlogPostTranslationPostIdLocaleCompoundUniqueInput
    AND?: BlogPostTranslationWhereInput | BlogPostTranslationWhereInput[]
    OR?: BlogPostTranslationWhereInput[]
    NOT?: BlogPostTranslationWhereInput | BlogPostTranslationWhereInput[]
    postId?: BigIntFilter<"BlogPostTranslation"> | bigint | number
    locale?: StringFilter<"BlogPostTranslation"> | string
    slug?: StringFilter<"BlogPostTranslation"> | string
    title?: StringFilter<"BlogPostTranslation"> | string
    excerpt?: StringFilter<"BlogPostTranslation"> | string
    metaTitle?: StringNullableFilter<"BlogPostTranslation"> | string | null
    metaDescription?: StringNullableFilter<"BlogPostTranslation"> | string | null
    coverAlt?: StringNullableFilter<"BlogPostTranslation"> | string | null
    contentJson?: StringFilter<"BlogPostTranslation"> | string
    contentHtml?: StringFilter<"BlogPostTranslation"> | string
    faqJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    tocJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    wordCount?: IntFilter<"BlogPostTranslation"> | number
    readingMinutes?: IntFilter<"BlogPostTranslation"> | number
    status?: EnumBlogPostStatusFilter<"BlogPostTranslation"> | $Enums.BlogPostStatus
    publishedAt?: DateTimeNullableFilter<"BlogPostTranslation"> | Date | string | null
    categoryId?: IntNullableFilter<"BlogPostTranslation"> | number | null
    updatedAt?: DateTimeFilter<"BlogPostTranslation"> | Date | string
    post?: XOR<BlogPostScalarRelationFilter, BlogPostWhereInput>
  }, "id" | "locale_slug" | "postId_locale">

  export type BlogPostTranslationOrderByWithAggregationInput = {
    id?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    slug?: SortOrder
    title?: SortOrder
    excerpt?: SortOrder
    metaTitle?: SortOrderInput | SortOrder
    metaDescription?: SortOrderInput | SortOrder
    coverAlt?: SortOrderInput | SortOrder
    contentJson?: SortOrder
    contentHtml?: SortOrder
    faqJson?: SortOrderInput | SortOrder
    tocJson?: SortOrderInput | SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    status?: SortOrder
    publishedAt?: SortOrderInput | SortOrder
    categoryId?: SortOrderInput | SortOrder
    updatedAt?: SortOrder
    _count?: BlogPostTranslationCountOrderByAggregateInput
    _avg?: BlogPostTranslationAvgOrderByAggregateInput
    _max?: BlogPostTranslationMaxOrderByAggregateInput
    _min?: BlogPostTranslationMinOrderByAggregateInput
    _sum?: BlogPostTranslationSumOrderByAggregateInput
  }

  export type BlogPostTranslationScalarWhereWithAggregatesInput = {
    AND?: BlogPostTranslationScalarWhereWithAggregatesInput | BlogPostTranslationScalarWhereWithAggregatesInput[]
    OR?: BlogPostTranslationScalarWhereWithAggregatesInput[]
    NOT?: BlogPostTranslationScalarWhereWithAggregatesInput | BlogPostTranslationScalarWhereWithAggregatesInput[]
    id?: BigIntWithAggregatesFilter<"BlogPostTranslation"> | bigint | number
    postId?: BigIntWithAggregatesFilter<"BlogPostTranslation"> | bigint | number
    locale?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    slug?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    title?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    excerpt?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    metaTitle?: StringNullableWithAggregatesFilter<"BlogPostTranslation"> | string | null
    metaDescription?: StringNullableWithAggregatesFilter<"BlogPostTranslation"> | string | null
    coverAlt?: StringNullableWithAggregatesFilter<"BlogPostTranslation"> | string | null
    contentJson?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    contentHtml?: StringWithAggregatesFilter<"BlogPostTranslation"> | string
    faqJson?: StringNullableWithAggregatesFilter<"BlogPostTranslation"> | string | null
    tocJson?: StringNullableWithAggregatesFilter<"BlogPostTranslation"> | string | null
    wordCount?: IntWithAggregatesFilter<"BlogPostTranslation"> | number
    readingMinutes?: IntWithAggregatesFilter<"BlogPostTranslation"> | number
    status?: EnumBlogPostStatusWithAggregatesFilter<"BlogPostTranslation"> | $Enums.BlogPostStatus
    publishedAt?: DateTimeNullableWithAggregatesFilter<"BlogPostTranslation"> | Date | string | null
    categoryId?: IntNullableWithAggregatesFilter<"BlogPostTranslation"> | number | null
    updatedAt?: DateTimeWithAggregatesFilter<"BlogPostTranslation"> | Date | string
  }

  export type BlogSlugRedirectWhereInput = {
    AND?: BlogSlugRedirectWhereInput | BlogSlugRedirectWhereInput[]
    OR?: BlogSlugRedirectWhereInput[]
    NOT?: BlogSlugRedirectWhereInput | BlogSlugRedirectWhereInput[]
    locale?: StringFilter<"BlogSlugRedirect"> | string
    oldSlug?: StringFilter<"BlogSlugRedirect"> | string
    postId?: BigIntFilter<"BlogSlugRedirect"> | bigint | number
    createdAt?: DateTimeFilter<"BlogSlugRedirect"> | Date | string
    post?: XOR<BlogPostScalarRelationFilter, BlogPostWhereInput>
  }

  export type BlogSlugRedirectOrderByWithRelationInput = {
    locale?: SortOrder
    oldSlug?: SortOrder
    postId?: SortOrder
    createdAt?: SortOrder
    post?: BlogPostOrderByWithRelationInput
    _relevance?: BlogSlugRedirectOrderByRelevanceInput
  }

  export type BlogSlugRedirectWhereUniqueInput = Prisma.AtLeast<{
    locale_oldSlug?: BlogSlugRedirectLocaleOldSlugCompoundUniqueInput
    AND?: BlogSlugRedirectWhereInput | BlogSlugRedirectWhereInput[]
    OR?: BlogSlugRedirectWhereInput[]
    NOT?: BlogSlugRedirectWhereInput | BlogSlugRedirectWhereInput[]
    locale?: StringFilter<"BlogSlugRedirect"> | string
    oldSlug?: StringFilter<"BlogSlugRedirect"> | string
    postId?: BigIntFilter<"BlogSlugRedirect"> | bigint | number
    createdAt?: DateTimeFilter<"BlogSlugRedirect"> | Date | string
    post?: XOR<BlogPostScalarRelationFilter, BlogPostWhereInput>
  }, "locale_oldSlug">

  export type BlogSlugRedirectOrderByWithAggregationInput = {
    locale?: SortOrder
    oldSlug?: SortOrder
    postId?: SortOrder
    createdAt?: SortOrder
    _count?: BlogSlugRedirectCountOrderByAggregateInput
    _avg?: BlogSlugRedirectAvgOrderByAggregateInput
    _max?: BlogSlugRedirectMaxOrderByAggregateInput
    _min?: BlogSlugRedirectMinOrderByAggregateInput
    _sum?: BlogSlugRedirectSumOrderByAggregateInput
  }

  export type BlogSlugRedirectScalarWhereWithAggregatesInput = {
    AND?: BlogSlugRedirectScalarWhereWithAggregatesInput | BlogSlugRedirectScalarWhereWithAggregatesInput[]
    OR?: BlogSlugRedirectScalarWhereWithAggregatesInput[]
    NOT?: BlogSlugRedirectScalarWhereWithAggregatesInput | BlogSlugRedirectScalarWhereWithAggregatesInput[]
    locale?: StringWithAggregatesFilter<"BlogSlugRedirect"> | string
    oldSlug?: StringWithAggregatesFilter<"BlogSlugRedirect"> | string
    postId?: BigIntWithAggregatesFilter<"BlogSlugRedirect"> | bigint | number
    createdAt?: DateTimeWithAggregatesFilter<"BlogSlugRedirect"> | Date | string
  }

  export type BlogAdSlotWhereInput = {
    AND?: BlogAdSlotWhereInput | BlogAdSlotWhereInput[]
    OR?: BlogAdSlotWhereInput[]
    NOT?: BlogAdSlotWhereInput | BlogAdSlotWhereInput[]
    id?: IntFilter<"BlogAdSlot"> | number
    slotKey?: StringFilter<"BlogAdSlot"> | string
    provider?: EnumBlogAdProviderFilter<"BlogAdSlot"> | $Enums.BlogAdProvider
    adsenseSlotId?: StringNullableFilter<"BlogAdSlot"> | string | null
    updatedBy?: BigIntNullableFilter<"BlogAdSlot"> | bigint | number | null
    updatedAt?: DateTimeFilter<"BlogAdSlot"> | Date | string
    creatives?: BlogAdCreativeListRelationFilter
  }

  export type BlogAdSlotOrderByWithRelationInput = {
    id?: SortOrder
    slotKey?: SortOrder
    provider?: SortOrder
    adsenseSlotId?: SortOrderInput | SortOrder
    updatedBy?: SortOrderInput | SortOrder
    updatedAt?: SortOrder
    creatives?: BlogAdCreativeOrderByRelationAggregateInput
    _relevance?: BlogAdSlotOrderByRelevanceInput
  }

  export type BlogAdSlotWhereUniqueInput = Prisma.AtLeast<{
    id?: number
    slotKey?: string
    AND?: BlogAdSlotWhereInput | BlogAdSlotWhereInput[]
    OR?: BlogAdSlotWhereInput[]
    NOT?: BlogAdSlotWhereInput | BlogAdSlotWhereInput[]
    provider?: EnumBlogAdProviderFilter<"BlogAdSlot"> | $Enums.BlogAdProvider
    adsenseSlotId?: StringNullableFilter<"BlogAdSlot"> | string | null
    updatedBy?: BigIntNullableFilter<"BlogAdSlot"> | bigint | number | null
    updatedAt?: DateTimeFilter<"BlogAdSlot"> | Date | string
    creatives?: BlogAdCreativeListRelationFilter
  }, "id" | "slotKey">

  export type BlogAdSlotOrderByWithAggregationInput = {
    id?: SortOrder
    slotKey?: SortOrder
    provider?: SortOrder
    adsenseSlotId?: SortOrderInput | SortOrder
    updatedBy?: SortOrderInput | SortOrder
    updatedAt?: SortOrder
    _count?: BlogAdSlotCountOrderByAggregateInput
    _avg?: BlogAdSlotAvgOrderByAggregateInput
    _max?: BlogAdSlotMaxOrderByAggregateInput
    _min?: BlogAdSlotMinOrderByAggregateInput
    _sum?: BlogAdSlotSumOrderByAggregateInput
  }

  export type BlogAdSlotScalarWhereWithAggregatesInput = {
    AND?: BlogAdSlotScalarWhereWithAggregatesInput | BlogAdSlotScalarWhereWithAggregatesInput[]
    OR?: BlogAdSlotScalarWhereWithAggregatesInput[]
    NOT?: BlogAdSlotScalarWhereWithAggregatesInput | BlogAdSlotScalarWhereWithAggregatesInput[]
    id?: IntWithAggregatesFilter<"BlogAdSlot"> | number
    slotKey?: StringWithAggregatesFilter<"BlogAdSlot"> | string
    provider?: EnumBlogAdProviderWithAggregatesFilter<"BlogAdSlot"> | $Enums.BlogAdProvider
    adsenseSlotId?: StringNullableWithAggregatesFilter<"BlogAdSlot"> | string | null
    updatedBy?: BigIntNullableWithAggregatesFilter<"BlogAdSlot"> | bigint | number | null
    updatedAt?: DateTimeWithAggregatesFilter<"BlogAdSlot"> | Date | string
  }

  export type BlogAdCreativeWhereInput = {
    AND?: BlogAdCreativeWhereInput | BlogAdCreativeWhereInput[]
    OR?: BlogAdCreativeWhereInput[]
    NOT?: BlogAdCreativeWhereInput | BlogAdCreativeWhereInput[]
    id?: IntFilter<"BlogAdCreative"> | number
    slotId?: IntFilter<"BlogAdCreative"> | number
    name?: StringFilter<"BlogAdCreative"> | string
    imageUrl?: StringFilter<"BlogAdCreative"> | string
    mobileImageUrl?: StringNullableFilter<"BlogAdCreative"> | string | null
    linkUrl?: StringFilter<"BlogAdCreative"> | string
    alt?: StringFilter<"BlogAdCreative"> | string
    weight?: IntFilter<"BlogAdCreative"> | number
    startsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    endsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    active?: BoolFilter<"BlogAdCreative"> | boolean
    createdAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    updatedAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    slot?: XOR<BlogAdSlotScalarRelationFilter, BlogAdSlotWhereInput>
  }

  export type BlogAdCreativeOrderByWithRelationInput = {
    id?: SortOrder
    slotId?: SortOrder
    name?: SortOrder
    imageUrl?: SortOrder
    mobileImageUrl?: SortOrderInput | SortOrder
    linkUrl?: SortOrder
    alt?: SortOrder
    weight?: SortOrder
    startsAt?: SortOrderInput | SortOrder
    endsAt?: SortOrderInput | SortOrder
    active?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    slot?: BlogAdSlotOrderByWithRelationInput
    _relevance?: BlogAdCreativeOrderByRelevanceInput
  }

  export type BlogAdCreativeWhereUniqueInput = Prisma.AtLeast<{
    id?: number
    AND?: BlogAdCreativeWhereInput | BlogAdCreativeWhereInput[]
    OR?: BlogAdCreativeWhereInput[]
    NOT?: BlogAdCreativeWhereInput | BlogAdCreativeWhereInput[]
    slotId?: IntFilter<"BlogAdCreative"> | number
    name?: StringFilter<"BlogAdCreative"> | string
    imageUrl?: StringFilter<"BlogAdCreative"> | string
    mobileImageUrl?: StringNullableFilter<"BlogAdCreative"> | string | null
    linkUrl?: StringFilter<"BlogAdCreative"> | string
    alt?: StringFilter<"BlogAdCreative"> | string
    weight?: IntFilter<"BlogAdCreative"> | number
    startsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    endsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    active?: BoolFilter<"BlogAdCreative"> | boolean
    createdAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    updatedAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    slot?: XOR<BlogAdSlotScalarRelationFilter, BlogAdSlotWhereInput>
  }, "id">

  export type BlogAdCreativeOrderByWithAggregationInput = {
    id?: SortOrder
    slotId?: SortOrder
    name?: SortOrder
    imageUrl?: SortOrder
    mobileImageUrl?: SortOrderInput | SortOrder
    linkUrl?: SortOrder
    alt?: SortOrder
    weight?: SortOrder
    startsAt?: SortOrderInput | SortOrder
    endsAt?: SortOrderInput | SortOrder
    active?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrderInput | SortOrder
    _count?: BlogAdCreativeCountOrderByAggregateInput
    _avg?: BlogAdCreativeAvgOrderByAggregateInput
    _max?: BlogAdCreativeMaxOrderByAggregateInput
    _min?: BlogAdCreativeMinOrderByAggregateInput
    _sum?: BlogAdCreativeSumOrderByAggregateInput
  }

  export type BlogAdCreativeScalarWhereWithAggregatesInput = {
    AND?: BlogAdCreativeScalarWhereWithAggregatesInput | BlogAdCreativeScalarWhereWithAggregatesInput[]
    OR?: BlogAdCreativeScalarWhereWithAggregatesInput[]
    NOT?: BlogAdCreativeScalarWhereWithAggregatesInput | BlogAdCreativeScalarWhereWithAggregatesInput[]
    id?: IntWithAggregatesFilter<"BlogAdCreative"> | number
    slotId?: IntWithAggregatesFilter<"BlogAdCreative"> | number
    name?: StringWithAggregatesFilter<"BlogAdCreative"> | string
    imageUrl?: StringWithAggregatesFilter<"BlogAdCreative"> | string
    mobileImageUrl?: StringNullableWithAggregatesFilter<"BlogAdCreative"> | string | null
    linkUrl?: StringWithAggregatesFilter<"BlogAdCreative"> | string
    alt?: StringWithAggregatesFilter<"BlogAdCreative"> | string
    weight?: IntWithAggregatesFilter<"BlogAdCreative"> | number
    startsAt?: DateTimeNullableWithAggregatesFilter<"BlogAdCreative"> | Date | string | null
    endsAt?: DateTimeNullableWithAggregatesFilter<"BlogAdCreative"> | Date | string | null
    active?: BoolWithAggregatesFilter<"BlogAdCreative"> | boolean
    createdAt?: DateTimeWithAggregatesFilter<"BlogAdCreative"> | Date | string
    updatedAt?: DateTimeWithAggregatesFilter<"BlogAdCreative"> | Date | string
    deletedAt?: DateTimeNullableWithAggregatesFilter<"BlogAdCreative"> | Date | string | null
  }

  export type BlogPostDailyWhereInput = {
    AND?: BlogPostDailyWhereInput | BlogPostDailyWhereInput[]
    OR?: BlogPostDailyWhereInput[]
    NOT?: BlogPostDailyWhereInput | BlogPostDailyWhereInput[]
    day?: DateTimeFilter<"BlogPostDaily"> | Date | string
    postId?: BigIntFilter<"BlogPostDaily"> | bigint | number
    locale?: StringFilter<"BlogPostDaily"> | string
    views?: IntFilter<"BlogPostDaily"> | number
    uniques?: IntFilter<"BlogPostDaily"> | number
    readCount?: IntFilter<"BlogPostDaily"> | number
    readSeconds?: BigIntFilter<"BlogPostDaily"> | bigint | number
    readSamples?: IntFilter<"BlogPostDaily"> | number
    depth25?: IntFilter<"BlogPostDaily"> | number
    depth50?: IntFilter<"BlogPostDaily"> | number
    depth75?: IntFilter<"BlogPostDaily"> | number
    depth100?: IntFilter<"BlogPostDaily"> | number
  }

  export type BlogPostDailyOrderByWithRelationInput = {
    day?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
    _relevance?: BlogPostDailyOrderByRelevanceInput
  }

  export type BlogPostDailyWhereUniqueInput = Prisma.AtLeast<{
    day_postId_locale?: BlogPostDailyDayPostIdLocaleCompoundUniqueInput
    AND?: BlogPostDailyWhereInput | BlogPostDailyWhereInput[]
    OR?: BlogPostDailyWhereInput[]
    NOT?: BlogPostDailyWhereInput | BlogPostDailyWhereInput[]
    day?: DateTimeFilter<"BlogPostDaily"> | Date | string
    postId?: BigIntFilter<"BlogPostDaily"> | bigint | number
    locale?: StringFilter<"BlogPostDaily"> | string
    views?: IntFilter<"BlogPostDaily"> | number
    uniques?: IntFilter<"BlogPostDaily"> | number
    readCount?: IntFilter<"BlogPostDaily"> | number
    readSeconds?: BigIntFilter<"BlogPostDaily"> | bigint | number
    readSamples?: IntFilter<"BlogPostDaily"> | number
    depth25?: IntFilter<"BlogPostDaily"> | number
    depth50?: IntFilter<"BlogPostDaily"> | number
    depth75?: IntFilter<"BlogPostDaily"> | number
    depth100?: IntFilter<"BlogPostDaily"> | number
  }, "day_postId_locale">

  export type BlogPostDailyOrderByWithAggregationInput = {
    day?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
    _count?: BlogPostDailyCountOrderByAggregateInput
    _avg?: BlogPostDailyAvgOrderByAggregateInput
    _max?: BlogPostDailyMaxOrderByAggregateInput
    _min?: BlogPostDailyMinOrderByAggregateInput
    _sum?: BlogPostDailySumOrderByAggregateInput
  }

  export type BlogPostDailyScalarWhereWithAggregatesInput = {
    AND?: BlogPostDailyScalarWhereWithAggregatesInput | BlogPostDailyScalarWhereWithAggregatesInput[]
    OR?: BlogPostDailyScalarWhereWithAggregatesInput[]
    NOT?: BlogPostDailyScalarWhereWithAggregatesInput | BlogPostDailyScalarWhereWithAggregatesInput[]
    day?: DateTimeWithAggregatesFilter<"BlogPostDaily"> | Date | string
    postId?: BigIntWithAggregatesFilter<"BlogPostDaily"> | bigint | number
    locale?: StringWithAggregatesFilter<"BlogPostDaily"> | string
    views?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    uniques?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    readCount?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    readSeconds?: BigIntWithAggregatesFilter<"BlogPostDaily"> | bigint | number
    readSamples?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    depth25?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    depth50?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    depth75?: IntWithAggregatesFilter<"BlogPostDaily"> | number
    depth100?: IntWithAggregatesFilter<"BlogPostDaily"> | number
  }

  export type BlogSiteDailyWhereInput = {
    AND?: BlogSiteDailyWhereInput | BlogSiteDailyWhereInput[]
    OR?: BlogSiteDailyWhereInput[]
    NOT?: BlogSiteDailyWhereInput | BlogSiteDailyWhereInput[]
    day?: DateTimeFilter<"BlogSiteDaily"> | Date | string
    views?: IntFilter<"BlogSiteDaily"> | number
    uniques?: IntFilter<"BlogSiteDaily"> | number
    sessions?: IntFilter<"BlogSiteDaily"> | number
    engagedSessions?: IntFilter<"BlogSiteDaily"> | number
    adblock?: IntFilter<"BlogSiteDaily"> | number
    readCount?: IntFilter<"BlogSiteDaily"> | number
    readSeconds?: BigIntFilter<"BlogSiteDaily"> | bigint | number
    readSamples?: IntFilter<"BlogSiteDaily"> | number
    depth25?: IntFilter<"BlogSiteDaily"> | number
    depth50?: IntFilter<"BlogSiteDaily"> | number
    depth75?: IntFilter<"BlogSiteDaily"> | number
    depth100?: IntFilter<"BlogSiteDaily"> | number
  }

  export type BlogSiteDailyOrderByWithRelationInput = {
    day?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailyWhereUniqueInput = Prisma.AtLeast<{
    day?: Date | string
    AND?: BlogSiteDailyWhereInput | BlogSiteDailyWhereInput[]
    OR?: BlogSiteDailyWhereInput[]
    NOT?: BlogSiteDailyWhereInput | BlogSiteDailyWhereInput[]
    views?: IntFilter<"BlogSiteDaily"> | number
    uniques?: IntFilter<"BlogSiteDaily"> | number
    sessions?: IntFilter<"BlogSiteDaily"> | number
    engagedSessions?: IntFilter<"BlogSiteDaily"> | number
    adblock?: IntFilter<"BlogSiteDaily"> | number
    readCount?: IntFilter<"BlogSiteDaily"> | number
    readSeconds?: BigIntFilter<"BlogSiteDaily"> | bigint | number
    readSamples?: IntFilter<"BlogSiteDaily"> | number
    depth25?: IntFilter<"BlogSiteDaily"> | number
    depth50?: IntFilter<"BlogSiteDaily"> | number
    depth75?: IntFilter<"BlogSiteDaily"> | number
    depth100?: IntFilter<"BlogSiteDaily"> | number
  }, "day">

  export type BlogSiteDailyOrderByWithAggregationInput = {
    day?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
    _count?: BlogSiteDailyCountOrderByAggregateInput
    _avg?: BlogSiteDailyAvgOrderByAggregateInput
    _max?: BlogSiteDailyMaxOrderByAggregateInput
    _min?: BlogSiteDailyMinOrderByAggregateInput
    _sum?: BlogSiteDailySumOrderByAggregateInput
  }

  export type BlogSiteDailyScalarWhereWithAggregatesInput = {
    AND?: BlogSiteDailyScalarWhereWithAggregatesInput | BlogSiteDailyScalarWhereWithAggregatesInput[]
    OR?: BlogSiteDailyScalarWhereWithAggregatesInput[]
    NOT?: BlogSiteDailyScalarWhereWithAggregatesInput | BlogSiteDailyScalarWhereWithAggregatesInput[]
    day?: DateTimeWithAggregatesFilter<"BlogSiteDaily"> | Date | string
    views?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    uniques?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    sessions?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    engagedSessions?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    adblock?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    readCount?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    readSeconds?: BigIntWithAggregatesFilter<"BlogSiteDaily"> | bigint | number
    readSamples?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    depth25?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    depth50?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    depth75?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
    depth100?: IntWithAggregatesFilter<"BlogSiteDaily"> | number
  }

  export type BlogDimDailyWhereInput = {
    AND?: BlogDimDailyWhereInput | BlogDimDailyWhereInput[]
    OR?: BlogDimDailyWhereInput[]
    NOT?: BlogDimDailyWhereInput | BlogDimDailyWhereInput[]
    day?: DateTimeFilter<"BlogDimDaily"> | Date | string
    dim?: StringFilter<"BlogDimDaily"> | string
    value?: StringFilter<"BlogDimDaily"> | string
    views?: IntFilter<"BlogDimDaily"> | number
  }

  export type BlogDimDailyOrderByWithRelationInput = {
    day?: SortOrder
    dim?: SortOrder
    value?: SortOrder
    views?: SortOrder
    _relevance?: BlogDimDailyOrderByRelevanceInput
  }

  export type BlogDimDailyWhereUniqueInput = Prisma.AtLeast<{
    day_dim_value?: BlogDimDailyDayDimValueCompoundUniqueInput
    AND?: BlogDimDailyWhereInput | BlogDimDailyWhereInput[]
    OR?: BlogDimDailyWhereInput[]
    NOT?: BlogDimDailyWhereInput | BlogDimDailyWhereInput[]
    day?: DateTimeFilter<"BlogDimDaily"> | Date | string
    dim?: StringFilter<"BlogDimDaily"> | string
    value?: StringFilter<"BlogDimDaily"> | string
    views?: IntFilter<"BlogDimDaily"> | number
  }, "day_dim_value">

  export type BlogDimDailyOrderByWithAggregationInput = {
    day?: SortOrder
    dim?: SortOrder
    value?: SortOrder
    views?: SortOrder
    _count?: BlogDimDailyCountOrderByAggregateInput
    _avg?: BlogDimDailyAvgOrderByAggregateInput
    _max?: BlogDimDailyMaxOrderByAggregateInput
    _min?: BlogDimDailyMinOrderByAggregateInput
    _sum?: BlogDimDailySumOrderByAggregateInput
  }

  export type BlogDimDailyScalarWhereWithAggregatesInput = {
    AND?: BlogDimDailyScalarWhereWithAggregatesInput | BlogDimDailyScalarWhereWithAggregatesInput[]
    OR?: BlogDimDailyScalarWhereWithAggregatesInput[]
    NOT?: BlogDimDailyScalarWhereWithAggregatesInput | BlogDimDailyScalarWhereWithAggregatesInput[]
    day?: DateTimeWithAggregatesFilter<"BlogDimDaily"> | Date | string
    dim?: StringWithAggregatesFilter<"BlogDimDaily"> | string
    value?: StringWithAggregatesFilter<"BlogDimDaily"> | string
    views?: IntWithAggregatesFilter<"BlogDimDaily"> | number
  }

  export type BlogAdDailyWhereInput = {
    AND?: BlogAdDailyWhereInput | BlogAdDailyWhereInput[]
    OR?: BlogAdDailyWhereInput[]
    NOT?: BlogAdDailyWhereInput | BlogAdDailyWhereInput[]
    day?: DateTimeFilter<"BlogAdDaily"> | Date | string
    slotId?: IntFilter<"BlogAdDaily"> | number
    creativeId?: IntFilter<"BlogAdDaily"> | number
    impressions?: IntFilter<"BlogAdDaily"> | number
    clicks?: IntFilter<"BlogAdDaily"> | number
  }

  export type BlogAdDailyOrderByWithRelationInput = {
    day?: SortOrder
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogAdDailyWhereUniqueInput = Prisma.AtLeast<{
    day_slotId_creativeId?: BlogAdDailyDaySlotIdCreativeIdCompoundUniqueInput
    AND?: BlogAdDailyWhereInput | BlogAdDailyWhereInput[]
    OR?: BlogAdDailyWhereInput[]
    NOT?: BlogAdDailyWhereInput | BlogAdDailyWhereInput[]
    day?: DateTimeFilter<"BlogAdDaily"> | Date | string
    slotId?: IntFilter<"BlogAdDaily"> | number
    creativeId?: IntFilter<"BlogAdDaily"> | number
    impressions?: IntFilter<"BlogAdDaily"> | number
    clicks?: IntFilter<"BlogAdDaily"> | number
  }, "day_slotId_creativeId">

  export type BlogAdDailyOrderByWithAggregationInput = {
    day?: SortOrder
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
    _count?: BlogAdDailyCountOrderByAggregateInput
    _avg?: BlogAdDailyAvgOrderByAggregateInput
    _max?: BlogAdDailyMaxOrderByAggregateInput
    _min?: BlogAdDailyMinOrderByAggregateInput
    _sum?: BlogAdDailySumOrderByAggregateInput
  }

  export type BlogAdDailyScalarWhereWithAggregatesInput = {
    AND?: BlogAdDailyScalarWhereWithAggregatesInput | BlogAdDailyScalarWhereWithAggregatesInput[]
    OR?: BlogAdDailyScalarWhereWithAggregatesInput[]
    NOT?: BlogAdDailyScalarWhereWithAggregatesInput | BlogAdDailyScalarWhereWithAggregatesInput[]
    day?: DateTimeWithAggregatesFilter<"BlogAdDaily"> | Date | string
    slotId?: IntWithAggregatesFilter<"BlogAdDaily"> | number
    creativeId?: IntWithAggregatesFilter<"BlogAdDaily"> | number
    impressions?: IntWithAggregatesFilter<"BlogAdDaily"> | number
    clicks?: IntWithAggregatesFilter<"BlogAdDaily"> | number
  }

  export type BlogCategoryCreateInput = {
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn?: string | null
    descriptionAr?: string | null
    sortOrder?: number
    postsCount?: number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    posts?: BlogPostCreateNestedManyWithoutCategoryInput
  }

  export type BlogCategoryUncheckedCreateInput = {
    id?: number
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn?: string | null
    descriptionAr?: string | null
    sortOrder?: number
    postsCount?: number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    posts?: BlogPostUncheckedCreateNestedManyWithoutCategoryInput
  }

  export type BlogCategoryUpdateInput = {
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    posts?: BlogPostUpdateManyWithoutCategoryNestedInput
  }

  export type BlogCategoryUncheckedUpdateInput = {
    id?: IntFieldUpdateOperationsInput | number
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    posts?: BlogPostUncheckedUpdateManyWithoutCategoryNestedInput
  }

  export type BlogCategoryCreateManyInput = {
    id?: number
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn?: string | null
    descriptionAr?: string | null
    sortOrder?: number
    postsCount?: number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogCategoryUpdateManyMutationInput = {
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogCategoryUncheckedUpdateManyInput = {
    id?: IntFieldUpdateOperationsInput | number
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostCreateInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    category?: BlogCategoryCreateNestedOneWithoutPostsInput
    translations?: BlogPostTranslationCreateNestedManyWithoutPostInput
    redirects?: BlogSlugRedirectCreateNestedManyWithoutPostInput
  }

  export type BlogPostUncheckedCreateInput = {
    id?: bigint | number
    categoryId?: number | null
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    translations?: BlogPostTranslationUncheckedCreateNestedManyWithoutPostInput
    redirects?: BlogSlugRedirectUncheckedCreateNestedManyWithoutPostInput
  }

  export type BlogPostUpdateInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    category?: BlogCategoryUpdateOneWithoutPostsNestedInput
    translations?: BlogPostTranslationUpdateManyWithoutPostNestedInput
    redirects?: BlogSlugRedirectUpdateManyWithoutPostNestedInput
  }

  export type BlogPostUncheckedUpdateInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    translations?: BlogPostTranslationUncheckedUpdateManyWithoutPostNestedInput
    redirects?: BlogSlugRedirectUncheckedUpdateManyWithoutPostNestedInput
  }

  export type BlogPostCreateManyInput = {
    id?: bigint | number
    categoryId?: number | null
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogPostUpdateManyMutationInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostUncheckedUpdateManyInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostTranslationCreateInput = {
    id?: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
    post: BlogPostCreateNestedOneWithoutTranslationsInput
  }

  export type BlogPostTranslationUncheckedCreateInput = {
    id?: bigint | number
    postId: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
  }

  export type BlogPostTranslationUpdateInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    post?: BlogPostUpdateOneRequiredWithoutTranslationsNestedInput
  }

  export type BlogPostTranslationUncheckedUpdateInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogPostTranslationCreateManyInput = {
    id?: bigint | number
    postId: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
  }

  export type BlogPostTranslationUpdateManyMutationInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogPostTranslationUncheckedUpdateManyInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectCreateInput = {
    locale: string
    oldSlug: string
    createdAt?: Date | string
    post: BlogPostCreateNestedOneWithoutRedirectsInput
  }

  export type BlogSlugRedirectUncheckedCreateInput = {
    locale: string
    oldSlug: string
    postId: bigint | number
    createdAt?: Date | string
  }

  export type BlogSlugRedirectUpdateInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    post?: BlogPostUpdateOneRequiredWithoutRedirectsNestedInput
  }

  export type BlogSlugRedirectUncheckedUpdateInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectCreateManyInput = {
    locale: string
    oldSlug: string
    postId: bigint | number
    createdAt?: Date | string
  }

  export type BlogSlugRedirectUpdateManyMutationInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectUncheckedUpdateManyInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogAdSlotCreateInput = {
    slotKey: string
    provider?: $Enums.BlogAdProvider
    adsenseSlotId?: string | null
    updatedBy?: bigint | number | null
    updatedAt?: Date | string
    creatives?: BlogAdCreativeCreateNestedManyWithoutSlotInput
  }

  export type BlogAdSlotUncheckedCreateInput = {
    id?: number
    slotKey: string
    provider?: $Enums.BlogAdProvider
    adsenseSlotId?: string | null
    updatedBy?: bigint | number | null
    updatedAt?: Date | string
    creatives?: BlogAdCreativeUncheckedCreateNestedManyWithoutSlotInput
  }

  export type BlogAdSlotUpdateInput = {
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    creatives?: BlogAdCreativeUpdateManyWithoutSlotNestedInput
  }

  export type BlogAdSlotUncheckedUpdateInput = {
    id?: IntFieldUpdateOperationsInput | number
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    creatives?: BlogAdCreativeUncheckedUpdateManyWithoutSlotNestedInput
  }

  export type BlogAdSlotCreateManyInput = {
    id?: number
    slotKey: string
    provider?: $Enums.BlogAdProvider
    adsenseSlotId?: string | null
    updatedBy?: bigint | number | null
    updatedAt?: Date | string
  }

  export type BlogAdSlotUpdateManyMutationInput = {
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogAdSlotUncheckedUpdateManyInput = {
    id?: IntFieldUpdateOperationsInput | number
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogAdCreativeCreateInput = {
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    slot: BlogAdSlotCreateNestedOneWithoutCreativesInput
  }

  export type BlogAdCreativeUncheckedCreateInput = {
    id?: number
    slotId: number
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogAdCreativeUpdateInput = {
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    slot?: BlogAdSlotUpdateOneRequiredWithoutCreativesNestedInput
  }

  export type BlogAdCreativeUncheckedUpdateInput = {
    id?: IntFieldUpdateOperationsInput | number
    slotId?: IntFieldUpdateOperationsInput | number
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogAdCreativeCreateManyInput = {
    id?: number
    slotId: number
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogAdCreativeUpdateManyMutationInput = {
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogAdCreativeUncheckedUpdateManyInput = {
    id?: IntFieldUpdateOperationsInput | number
    slotId?: IntFieldUpdateOperationsInput | number
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostDailyCreateInput = {
    day: Date | string
    postId: bigint | number
    locale: string
    views?: number
    uniques?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogPostDailyUncheckedCreateInput = {
    day: Date | string
    postId: bigint | number
    locale: string
    views?: number
    uniques?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogPostDailyUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogPostDailyUncheckedUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogPostDailyCreateManyInput = {
    day: Date | string
    postId: bigint | number
    locale: string
    views?: number
    uniques?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogPostDailyUpdateManyMutationInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogPostDailyUncheckedUpdateManyInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    postId?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogSiteDailyCreateInput = {
    day: Date | string
    views?: number
    uniques?: number
    sessions?: number
    engagedSessions?: number
    adblock?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogSiteDailyUncheckedCreateInput = {
    day: Date | string
    views?: number
    uniques?: number
    sessions?: number
    engagedSessions?: number
    adblock?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogSiteDailyUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    sessions?: IntFieldUpdateOperationsInput | number
    engagedSessions?: IntFieldUpdateOperationsInput | number
    adblock?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogSiteDailyUncheckedUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    sessions?: IntFieldUpdateOperationsInput | number
    engagedSessions?: IntFieldUpdateOperationsInput | number
    adblock?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogSiteDailyCreateManyInput = {
    day: Date | string
    views?: number
    uniques?: number
    sessions?: number
    engagedSessions?: number
    adblock?: number
    readCount?: number
    readSeconds?: bigint | number
    readSamples?: number
    depth25?: number
    depth50?: number
    depth75?: number
    depth100?: number
  }

  export type BlogSiteDailyUpdateManyMutationInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    sessions?: IntFieldUpdateOperationsInput | number
    engagedSessions?: IntFieldUpdateOperationsInput | number
    adblock?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogSiteDailyUncheckedUpdateManyInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    views?: IntFieldUpdateOperationsInput | number
    uniques?: IntFieldUpdateOperationsInput | number
    sessions?: IntFieldUpdateOperationsInput | number
    engagedSessions?: IntFieldUpdateOperationsInput | number
    adblock?: IntFieldUpdateOperationsInput | number
    readCount?: IntFieldUpdateOperationsInput | number
    readSeconds?: BigIntFieldUpdateOperationsInput | bigint | number
    readSamples?: IntFieldUpdateOperationsInput | number
    depth25?: IntFieldUpdateOperationsInput | number
    depth50?: IntFieldUpdateOperationsInput | number
    depth75?: IntFieldUpdateOperationsInput | number
    depth100?: IntFieldUpdateOperationsInput | number
  }

  export type BlogDimDailyCreateInput = {
    day: Date | string
    dim: string
    value: string
    views?: number
  }

  export type BlogDimDailyUncheckedCreateInput = {
    day: Date | string
    dim: string
    value: string
    views?: number
  }

  export type BlogDimDailyUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    dim?: StringFieldUpdateOperationsInput | string
    value?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
  }

  export type BlogDimDailyUncheckedUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    dim?: StringFieldUpdateOperationsInput | string
    value?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
  }

  export type BlogDimDailyCreateManyInput = {
    day: Date | string
    dim: string
    value: string
    views?: number
  }

  export type BlogDimDailyUpdateManyMutationInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    dim?: StringFieldUpdateOperationsInput | string
    value?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
  }

  export type BlogDimDailyUncheckedUpdateManyInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    dim?: StringFieldUpdateOperationsInput | string
    value?: StringFieldUpdateOperationsInput | string
    views?: IntFieldUpdateOperationsInput | number
  }

  export type BlogAdDailyCreateInput = {
    day: Date | string
    slotId: number
    creativeId?: number
    impressions?: number
    clicks?: number
  }

  export type BlogAdDailyUncheckedCreateInput = {
    day: Date | string
    slotId: number
    creativeId?: number
    impressions?: number
    clicks?: number
  }

  export type BlogAdDailyUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    slotId?: IntFieldUpdateOperationsInput | number
    creativeId?: IntFieldUpdateOperationsInput | number
    impressions?: IntFieldUpdateOperationsInput | number
    clicks?: IntFieldUpdateOperationsInput | number
  }

  export type BlogAdDailyUncheckedUpdateInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    slotId?: IntFieldUpdateOperationsInput | number
    creativeId?: IntFieldUpdateOperationsInput | number
    impressions?: IntFieldUpdateOperationsInput | number
    clicks?: IntFieldUpdateOperationsInput | number
  }

  export type BlogAdDailyCreateManyInput = {
    day: Date | string
    slotId: number
    creativeId?: number
    impressions?: number
    clicks?: number
  }

  export type BlogAdDailyUpdateManyMutationInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    slotId?: IntFieldUpdateOperationsInput | number
    creativeId?: IntFieldUpdateOperationsInput | number
    impressions?: IntFieldUpdateOperationsInput | number
    clicks?: IntFieldUpdateOperationsInput | number
  }

  export type BlogAdDailyUncheckedUpdateManyInput = {
    day?: DateTimeFieldUpdateOperationsInput | Date | string
    slotId?: IntFieldUpdateOperationsInput | number
    creativeId?: IntFieldUpdateOperationsInput | number
    impressions?: IntFieldUpdateOperationsInput | number
    clicks?: IntFieldUpdateOperationsInput | number
  }

  export type IntFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel>
    in?: number[]
    notIn?: number[]
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntFilter<$PrismaModel> | number
  }

  export type StringFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[]
    notIn?: string[]
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringFilter<$PrismaModel> | string
  }

  export type StringNullableFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | null
    notIn?: string[] | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringNullableFilter<$PrismaModel> | string | null
  }

  export type DateTimeFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[]
    notIn?: Date[] | string[]
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeFilter<$PrismaModel> | Date | string
  }

  export type DateTimeNullableFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel> | null
    in?: Date[] | string[] | null
    notIn?: Date[] | string[] | null
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeNullableFilter<$PrismaModel> | Date | string | null
  }

  export type BlogPostListRelationFilter = {
    every?: BlogPostWhereInput
    some?: BlogPostWhereInput
    none?: BlogPostWhereInput
  }

  export type SortOrderInput = {
    sort: SortOrder
    nulls?: NullsOrder
  }

  export type BlogPostOrderByRelationAggregateInput = {
    _count?: SortOrder
  }

  export type BlogCategoryOrderByRelevanceInput = {
    fields: BlogCategoryOrderByRelevanceFieldEnum | BlogCategoryOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogCategoryCountOrderByAggregateInput = {
    id?: SortOrder
    slug?: SortOrder
    nameEn?: SortOrder
    nameAr?: SortOrder
    descriptionEn?: SortOrder
    descriptionAr?: SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogCategoryAvgOrderByAggregateInput = {
    id?: SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
  }

  export type BlogCategoryMaxOrderByAggregateInput = {
    id?: SortOrder
    slug?: SortOrder
    nameEn?: SortOrder
    nameAr?: SortOrder
    descriptionEn?: SortOrder
    descriptionAr?: SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogCategoryMinOrderByAggregateInput = {
    id?: SortOrder
    slug?: SortOrder
    nameEn?: SortOrder
    nameAr?: SortOrder
    descriptionEn?: SortOrder
    descriptionAr?: SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogCategorySumOrderByAggregateInput = {
    id?: SortOrder
    sortOrder?: SortOrder
    postsCount?: SortOrder
  }

  export type IntWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel>
    in?: number[]
    notIn?: number[]
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntWithAggregatesFilter<$PrismaModel> | number
    _count?: NestedIntFilter<$PrismaModel>
    _avg?: NestedFloatFilter<$PrismaModel>
    _sum?: NestedIntFilter<$PrismaModel>
    _min?: NestedIntFilter<$PrismaModel>
    _max?: NestedIntFilter<$PrismaModel>
  }

  export type StringWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[]
    notIn?: string[]
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringWithAggregatesFilter<$PrismaModel> | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedStringFilter<$PrismaModel>
    _max?: NestedStringFilter<$PrismaModel>
  }

  export type StringNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | null
    notIn?: string[] | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringNullableWithAggregatesFilter<$PrismaModel> | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedStringNullableFilter<$PrismaModel>
    _max?: NestedStringNullableFilter<$PrismaModel>
  }

  export type DateTimeWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[]
    notIn?: Date[] | string[]
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeWithAggregatesFilter<$PrismaModel> | Date | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedDateTimeFilter<$PrismaModel>
    _max?: NestedDateTimeFilter<$PrismaModel>
  }

  export type DateTimeNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel> | null
    in?: Date[] | string[] | null
    notIn?: Date[] | string[] | null
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeNullableWithAggregatesFilter<$PrismaModel> | Date | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedDateTimeNullableFilter<$PrismaModel>
    _max?: NestedDateTimeNullableFilter<$PrismaModel>
  }

  export type BigIntFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    in?: bigint[] | number[]
    notIn?: bigint[] | number[]
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntFilter<$PrismaModel> | bigint | number
  }

  export type IntNullableFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | null
    notIn?: number[] | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableFilter<$PrismaModel> | number | null
  }

  export type EnumBlogPostStatusFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogPostStatus | EnumBlogPostStatusFieldRefInput<$PrismaModel>
    in?: $Enums.BlogPostStatus[]
    notIn?: $Enums.BlogPostStatus[]
    not?: NestedEnumBlogPostStatusFilter<$PrismaModel> | $Enums.BlogPostStatus
  }

  export type BoolFilter<$PrismaModel = never> = {
    equals?: boolean | BooleanFieldRefInput<$PrismaModel>
    not?: NestedBoolFilter<$PrismaModel> | boolean
  }

  export type BlogCategoryNullableScalarRelationFilter = {
    is?: BlogCategoryWhereInput | null
    isNot?: BlogCategoryWhereInput | null
  }

  export type BlogPostTranslationListRelationFilter = {
    every?: BlogPostTranslationWhereInput
    some?: BlogPostTranslationWhereInput
    none?: BlogPostTranslationWhereInput
  }

  export type BlogSlugRedirectListRelationFilter = {
    every?: BlogSlugRedirectWhereInput
    some?: BlogSlugRedirectWhereInput
    none?: BlogSlugRedirectWhereInput
  }

  export type BlogPostTranslationOrderByRelationAggregateInput = {
    _count?: SortOrder
  }

  export type BlogSlugRedirectOrderByRelationAggregateInput = {
    _count?: SortOrder
  }

  export type BlogPostOrderByRelevanceInput = {
    fields: BlogPostOrderByRelevanceFieldEnum | BlogPostOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogPostCountOrderByAggregateInput = {
    id?: SortOrder
    categoryId?: SortOrder
    status?: SortOrder
    featured?: SortOrder
    coverUrl?: SortOrder
    coverWidth?: SortOrder
    coverHeight?: SortOrder
    authorUserId?: SortOrder
    authorName?: SortOrder
    publishedAt?: SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogPostAvgOrderByAggregateInput = {
    id?: SortOrder
    categoryId?: SortOrder
    coverWidth?: SortOrder
    coverHeight?: SortOrder
    authorUserId?: SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
  }

  export type BlogPostMaxOrderByAggregateInput = {
    id?: SortOrder
    categoryId?: SortOrder
    status?: SortOrder
    featured?: SortOrder
    coverUrl?: SortOrder
    coverWidth?: SortOrder
    coverHeight?: SortOrder
    authorUserId?: SortOrder
    authorName?: SortOrder
    publishedAt?: SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogPostMinOrderByAggregateInput = {
    id?: SortOrder
    categoryId?: SortOrder
    status?: SortOrder
    featured?: SortOrder
    coverUrl?: SortOrder
    coverWidth?: SortOrder
    coverHeight?: SortOrder
    authorUserId?: SortOrder
    authorName?: SortOrder
    publishedAt?: SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogPostSumOrderByAggregateInput = {
    id?: SortOrder
    categoryId?: SortOrder
    coverWidth?: SortOrder
    coverHeight?: SortOrder
    authorUserId?: SortOrder
    version?: SortOrder
    viewsTotal?: SortOrder
    createdBy?: SortOrder
    updatedBy?: SortOrder
  }

  export type BigIntWithAggregatesFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    in?: bigint[] | number[]
    notIn?: bigint[] | number[]
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntWithAggregatesFilter<$PrismaModel> | bigint | number
    _count?: NestedIntFilter<$PrismaModel>
    _avg?: NestedFloatFilter<$PrismaModel>
    _sum?: NestedBigIntFilter<$PrismaModel>
    _min?: NestedBigIntFilter<$PrismaModel>
    _max?: NestedBigIntFilter<$PrismaModel>
  }

  export type IntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | null
    notIn?: number[] | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableWithAggregatesFilter<$PrismaModel> | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedIntNullableFilter<$PrismaModel>
    _max?: NestedIntNullableFilter<$PrismaModel>
  }

  export type EnumBlogPostStatusWithAggregatesFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogPostStatus | EnumBlogPostStatusFieldRefInput<$PrismaModel>
    in?: $Enums.BlogPostStatus[]
    notIn?: $Enums.BlogPostStatus[]
    not?: NestedEnumBlogPostStatusWithAggregatesFilter<$PrismaModel> | $Enums.BlogPostStatus
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedEnumBlogPostStatusFilter<$PrismaModel>
    _max?: NestedEnumBlogPostStatusFilter<$PrismaModel>
  }

  export type BoolWithAggregatesFilter<$PrismaModel = never> = {
    equals?: boolean | BooleanFieldRefInput<$PrismaModel>
    not?: NestedBoolWithAggregatesFilter<$PrismaModel> | boolean
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedBoolFilter<$PrismaModel>
    _max?: NestedBoolFilter<$PrismaModel>
  }

  export type BlogPostScalarRelationFilter = {
    is?: BlogPostWhereInput
    isNot?: BlogPostWhereInput
  }

  export type BlogPostTranslationOrderByRelevanceInput = {
    fields: BlogPostTranslationOrderByRelevanceFieldEnum | BlogPostTranslationOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogPostTranslationLocaleSlugCompoundUniqueInput = {
    locale: string
    slug: string
  }

  export type BlogPostTranslationPostIdLocaleCompoundUniqueInput = {
    postId: bigint | number
    locale: string
  }

  export type BlogPostTranslationCountOrderByAggregateInput = {
    id?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    slug?: SortOrder
    title?: SortOrder
    excerpt?: SortOrder
    metaTitle?: SortOrder
    metaDescription?: SortOrder
    coverAlt?: SortOrder
    contentJson?: SortOrder
    contentHtml?: SortOrder
    faqJson?: SortOrder
    tocJson?: SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    status?: SortOrder
    publishedAt?: SortOrder
    categoryId?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogPostTranslationAvgOrderByAggregateInput = {
    id?: SortOrder
    postId?: SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    categoryId?: SortOrder
  }

  export type BlogPostTranslationMaxOrderByAggregateInput = {
    id?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    slug?: SortOrder
    title?: SortOrder
    excerpt?: SortOrder
    metaTitle?: SortOrder
    metaDescription?: SortOrder
    coverAlt?: SortOrder
    contentJson?: SortOrder
    contentHtml?: SortOrder
    faqJson?: SortOrder
    tocJson?: SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    status?: SortOrder
    publishedAt?: SortOrder
    categoryId?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogPostTranslationMinOrderByAggregateInput = {
    id?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    slug?: SortOrder
    title?: SortOrder
    excerpt?: SortOrder
    metaTitle?: SortOrder
    metaDescription?: SortOrder
    coverAlt?: SortOrder
    contentJson?: SortOrder
    contentHtml?: SortOrder
    faqJson?: SortOrder
    tocJson?: SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    status?: SortOrder
    publishedAt?: SortOrder
    categoryId?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogPostTranslationSumOrderByAggregateInput = {
    id?: SortOrder
    postId?: SortOrder
    wordCount?: SortOrder
    readingMinutes?: SortOrder
    categoryId?: SortOrder
  }

  export type BlogSlugRedirectOrderByRelevanceInput = {
    fields: BlogSlugRedirectOrderByRelevanceFieldEnum | BlogSlugRedirectOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogSlugRedirectLocaleOldSlugCompoundUniqueInput = {
    locale: string
    oldSlug: string
  }

  export type BlogSlugRedirectCountOrderByAggregateInput = {
    locale?: SortOrder
    oldSlug?: SortOrder
    postId?: SortOrder
    createdAt?: SortOrder
  }

  export type BlogSlugRedirectAvgOrderByAggregateInput = {
    postId?: SortOrder
  }

  export type BlogSlugRedirectMaxOrderByAggregateInput = {
    locale?: SortOrder
    oldSlug?: SortOrder
    postId?: SortOrder
    createdAt?: SortOrder
  }

  export type BlogSlugRedirectMinOrderByAggregateInput = {
    locale?: SortOrder
    oldSlug?: SortOrder
    postId?: SortOrder
    createdAt?: SortOrder
  }

  export type BlogSlugRedirectSumOrderByAggregateInput = {
    postId?: SortOrder
  }

  export type EnumBlogAdProviderFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogAdProvider | EnumBlogAdProviderFieldRefInput<$PrismaModel>
    in?: $Enums.BlogAdProvider[]
    notIn?: $Enums.BlogAdProvider[]
    not?: NestedEnumBlogAdProviderFilter<$PrismaModel> | $Enums.BlogAdProvider
  }

  export type BigIntNullableFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel> | null
    in?: bigint[] | number[] | null
    notIn?: bigint[] | number[] | null
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntNullableFilter<$PrismaModel> | bigint | number | null
  }

  export type BlogAdCreativeListRelationFilter = {
    every?: BlogAdCreativeWhereInput
    some?: BlogAdCreativeWhereInput
    none?: BlogAdCreativeWhereInput
  }

  export type BlogAdCreativeOrderByRelationAggregateInput = {
    _count?: SortOrder
  }

  export type BlogAdSlotOrderByRelevanceInput = {
    fields: BlogAdSlotOrderByRelevanceFieldEnum | BlogAdSlotOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogAdSlotCountOrderByAggregateInput = {
    id?: SortOrder
    slotKey?: SortOrder
    provider?: SortOrder
    adsenseSlotId?: SortOrder
    updatedBy?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogAdSlotAvgOrderByAggregateInput = {
    id?: SortOrder
    updatedBy?: SortOrder
  }

  export type BlogAdSlotMaxOrderByAggregateInput = {
    id?: SortOrder
    slotKey?: SortOrder
    provider?: SortOrder
    adsenseSlotId?: SortOrder
    updatedBy?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogAdSlotMinOrderByAggregateInput = {
    id?: SortOrder
    slotKey?: SortOrder
    provider?: SortOrder
    adsenseSlotId?: SortOrder
    updatedBy?: SortOrder
    updatedAt?: SortOrder
  }

  export type BlogAdSlotSumOrderByAggregateInput = {
    id?: SortOrder
    updatedBy?: SortOrder
  }

  export type EnumBlogAdProviderWithAggregatesFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogAdProvider | EnumBlogAdProviderFieldRefInput<$PrismaModel>
    in?: $Enums.BlogAdProvider[]
    notIn?: $Enums.BlogAdProvider[]
    not?: NestedEnumBlogAdProviderWithAggregatesFilter<$PrismaModel> | $Enums.BlogAdProvider
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedEnumBlogAdProviderFilter<$PrismaModel>
    _max?: NestedEnumBlogAdProviderFilter<$PrismaModel>
  }

  export type BigIntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel> | null
    in?: bigint[] | number[] | null
    notIn?: bigint[] | number[] | null
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntNullableWithAggregatesFilter<$PrismaModel> | bigint | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedBigIntNullableFilter<$PrismaModel>
    _min?: NestedBigIntNullableFilter<$PrismaModel>
    _max?: NestedBigIntNullableFilter<$PrismaModel>
  }

  export type BlogAdSlotScalarRelationFilter = {
    is?: BlogAdSlotWhereInput
    isNot?: BlogAdSlotWhereInput
  }

  export type BlogAdCreativeOrderByRelevanceInput = {
    fields: BlogAdCreativeOrderByRelevanceFieldEnum | BlogAdCreativeOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogAdCreativeCountOrderByAggregateInput = {
    id?: SortOrder
    slotId?: SortOrder
    name?: SortOrder
    imageUrl?: SortOrder
    mobileImageUrl?: SortOrder
    linkUrl?: SortOrder
    alt?: SortOrder
    weight?: SortOrder
    startsAt?: SortOrder
    endsAt?: SortOrder
    active?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogAdCreativeAvgOrderByAggregateInput = {
    id?: SortOrder
    slotId?: SortOrder
    weight?: SortOrder
  }

  export type BlogAdCreativeMaxOrderByAggregateInput = {
    id?: SortOrder
    slotId?: SortOrder
    name?: SortOrder
    imageUrl?: SortOrder
    mobileImageUrl?: SortOrder
    linkUrl?: SortOrder
    alt?: SortOrder
    weight?: SortOrder
    startsAt?: SortOrder
    endsAt?: SortOrder
    active?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogAdCreativeMinOrderByAggregateInput = {
    id?: SortOrder
    slotId?: SortOrder
    name?: SortOrder
    imageUrl?: SortOrder
    mobileImageUrl?: SortOrder
    linkUrl?: SortOrder
    alt?: SortOrder
    weight?: SortOrder
    startsAt?: SortOrder
    endsAt?: SortOrder
    active?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    deletedAt?: SortOrder
  }

  export type BlogAdCreativeSumOrderByAggregateInput = {
    id?: SortOrder
    slotId?: SortOrder
    weight?: SortOrder
  }

  export type BlogPostDailyOrderByRelevanceInput = {
    fields: BlogPostDailyOrderByRelevanceFieldEnum | BlogPostDailyOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogPostDailyDayPostIdLocaleCompoundUniqueInput = {
    day: Date | string
    postId: bigint | number
    locale: string
  }

  export type BlogPostDailyCountOrderByAggregateInput = {
    day?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogPostDailyAvgOrderByAggregateInput = {
    postId?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogPostDailyMaxOrderByAggregateInput = {
    day?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogPostDailyMinOrderByAggregateInput = {
    day?: SortOrder
    postId?: SortOrder
    locale?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogPostDailySumOrderByAggregateInput = {
    postId?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailyCountOrderByAggregateInput = {
    day?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailyAvgOrderByAggregateInput = {
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailyMaxOrderByAggregateInput = {
    day?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailyMinOrderByAggregateInput = {
    day?: SortOrder
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogSiteDailySumOrderByAggregateInput = {
    views?: SortOrder
    uniques?: SortOrder
    sessions?: SortOrder
    engagedSessions?: SortOrder
    adblock?: SortOrder
    readCount?: SortOrder
    readSeconds?: SortOrder
    readSamples?: SortOrder
    depth25?: SortOrder
    depth50?: SortOrder
    depth75?: SortOrder
    depth100?: SortOrder
  }

  export type BlogDimDailyOrderByRelevanceInput = {
    fields: BlogDimDailyOrderByRelevanceFieldEnum | BlogDimDailyOrderByRelevanceFieldEnum[]
    sort: SortOrder
    search: string
  }

  export type BlogDimDailyDayDimValueCompoundUniqueInput = {
    day: Date | string
    dim: string
    value: string
  }

  export type BlogDimDailyCountOrderByAggregateInput = {
    day?: SortOrder
    dim?: SortOrder
    value?: SortOrder
    views?: SortOrder
  }

  export type BlogDimDailyAvgOrderByAggregateInput = {
    views?: SortOrder
  }

  export type BlogDimDailyMaxOrderByAggregateInput = {
    day?: SortOrder
    dim?: SortOrder
    value?: SortOrder
    views?: SortOrder
  }

  export type BlogDimDailyMinOrderByAggregateInput = {
    day?: SortOrder
    dim?: SortOrder
    value?: SortOrder
    views?: SortOrder
  }

  export type BlogDimDailySumOrderByAggregateInput = {
    views?: SortOrder
  }

  export type BlogAdDailyDaySlotIdCreativeIdCompoundUniqueInput = {
    day: Date | string
    slotId: number
    creativeId: number
  }

  export type BlogAdDailyCountOrderByAggregateInput = {
    day?: SortOrder
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogAdDailyAvgOrderByAggregateInput = {
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogAdDailyMaxOrderByAggregateInput = {
    day?: SortOrder
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogAdDailyMinOrderByAggregateInput = {
    day?: SortOrder
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogAdDailySumOrderByAggregateInput = {
    slotId?: SortOrder
    creativeId?: SortOrder
    impressions?: SortOrder
    clicks?: SortOrder
  }

  export type BlogPostCreateNestedManyWithoutCategoryInput = {
    create?: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput> | BlogPostCreateWithoutCategoryInput[] | BlogPostUncheckedCreateWithoutCategoryInput[]
    connectOrCreate?: BlogPostCreateOrConnectWithoutCategoryInput | BlogPostCreateOrConnectWithoutCategoryInput[]
    createMany?: BlogPostCreateManyCategoryInputEnvelope
    connect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
  }

  export type BlogPostUncheckedCreateNestedManyWithoutCategoryInput = {
    create?: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput> | BlogPostCreateWithoutCategoryInput[] | BlogPostUncheckedCreateWithoutCategoryInput[]
    connectOrCreate?: BlogPostCreateOrConnectWithoutCategoryInput | BlogPostCreateOrConnectWithoutCategoryInput[]
    createMany?: BlogPostCreateManyCategoryInputEnvelope
    connect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
  }

  export type StringFieldUpdateOperationsInput = {
    set?: string
  }

  export type NullableStringFieldUpdateOperationsInput = {
    set?: string | null
  }

  export type IntFieldUpdateOperationsInput = {
    set?: number
    increment?: number
    decrement?: number
    multiply?: number
    divide?: number
  }

  export type DateTimeFieldUpdateOperationsInput = {
    set?: Date | string
  }

  export type NullableDateTimeFieldUpdateOperationsInput = {
    set?: Date | string | null
  }

  export type BlogPostUpdateManyWithoutCategoryNestedInput = {
    create?: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput> | BlogPostCreateWithoutCategoryInput[] | BlogPostUncheckedCreateWithoutCategoryInput[]
    connectOrCreate?: BlogPostCreateOrConnectWithoutCategoryInput | BlogPostCreateOrConnectWithoutCategoryInput[]
    upsert?: BlogPostUpsertWithWhereUniqueWithoutCategoryInput | BlogPostUpsertWithWhereUniqueWithoutCategoryInput[]
    createMany?: BlogPostCreateManyCategoryInputEnvelope
    set?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    disconnect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    delete?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    connect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    update?: BlogPostUpdateWithWhereUniqueWithoutCategoryInput | BlogPostUpdateWithWhereUniqueWithoutCategoryInput[]
    updateMany?: BlogPostUpdateManyWithWhereWithoutCategoryInput | BlogPostUpdateManyWithWhereWithoutCategoryInput[]
    deleteMany?: BlogPostScalarWhereInput | BlogPostScalarWhereInput[]
  }

  export type BlogPostUncheckedUpdateManyWithoutCategoryNestedInput = {
    create?: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput> | BlogPostCreateWithoutCategoryInput[] | BlogPostUncheckedCreateWithoutCategoryInput[]
    connectOrCreate?: BlogPostCreateOrConnectWithoutCategoryInput | BlogPostCreateOrConnectWithoutCategoryInput[]
    upsert?: BlogPostUpsertWithWhereUniqueWithoutCategoryInput | BlogPostUpsertWithWhereUniqueWithoutCategoryInput[]
    createMany?: BlogPostCreateManyCategoryInputEnvelope
    set?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    disconnect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    delete?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    connect?: BlogPostWhereUniqueInput | BlogPostWhereUniqueInput[]
    update?: BlogPostUpdateWithWhereUniqueWithoutCategoryInput | BlogPostUpdateWithWhereUniqueWithoutCategoryInput[]
    updateMany?: BlogPostUpdateManyWithWhereWithoutCategoryInput | BlogPostUpdateManyWithWhereWithoutCategoryInput[]
    deleteMany?: BlogPostScalarWhereInput | BlogPostScalarWhereInput[]
  }

  export type BlogCategoryCreateNestedOneWithoutPostsInput = {
    create?: XOR<BlogCategoryCreateWithoutPostsInput, BlogCategoryUncheckedCreateWithoutPostsInput>
    connectOrCreate?: BlogCategoryCreateOrConnectWithoutPostsInput
    connect?: BlogCategoryWhereUniqueInput
  }

  export type BlogPostTranslationCreateNestedManyWithoutPostInput = {
    create?: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput> | BlogPostTranslationCreateWithoutPostInput[] | BlogPostTranslationUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogPostTranslationCreateOrConnectWithoutPostInput | BlogPostTranslationCreateOrConnectWithoutPostInput[]
    createMany?: BlogPostTranslationCreateManyPostInputEnvelope
    connect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
  }

  export type BlogSlugRedirectCreateNestedManyWithoutPostInput = {
    create?: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput> | BlogSlugRedirectCreateWithoutPostInput[] | BlogSlugRedirectUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogSlugRedirectCreateOrConnectWithoutPostInput | BlogSlugRedirectCreateOrConnectWithoutPostInput[]
    createMany?: BlogSlugRedirectCreateManyPostInputEnvelope
    connect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
  }

  export type BlogPostTranslationUncheckedCreateNestedManyWithoutPostInput = {
    create?: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput> | BlogPostTranslationCreateWithoutPostInput[] | BlogPostTranslationUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogPostTranslationCreateOrConnectWithoutPostInput | BlogPostTranslationCreateOrConnectWithoutPostInput[]
    createMany?: BlogPostTranslationCreateManyPostInputEnvelope
    connect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
  }

  export type BlogSlugRedirectUncheckedCreateNestedManyWithoutPostInput = {
    create?: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput> | BlogSlugRedirectCreateWithoutPostInput[] | BlogSlugRedirectUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogSlugRedirectCreateOrConnectWithoutPostInput | BlogSlugRedirectCreateOrConnectWithoutPostInput[]
    createMany?: BlogSlugRedirectCreateManyPostInputEnvelope
    connect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
  }

  export type BigIntFieldUpdateOperationsInput = {
    set?: bigint | number
    increment?: bigint | number
    decrement?: bigint | number
    multiply?: bigint | number
    divide?: bigint | number
  }

  export type EnumBlogPostStatusFieldUpdateOperationsInput = {
    set?: $Enums.BlogPostStatus
  }

  export type BoolFieldUpdateOperationsInput = {
    set?: boolean
  }

  export type NullableIntFieldUpdateOperationsInput = {
    set?: number | null
    increment?: number
    decrement?: number
    multiply?: number
    divide?: number
  }

  export type BlogCategoryUpdateOneWithoutPostsNestedInput = {
    create?: XOR<BlogCategoryCreateWithoutPostsInput, BlogCategoryUncheckedCreateWithoutPostsInput>
    connectOrCreate?: BlogCategoryCreateOrConnectWithoutPostsInput
    upsert?: BlogCategoryUpsertWithoutPostsInput
    disconnect?: BlogCategoryWhereInput | boolean
    delete?: BlogCategoryWhereInput | boolean
    connect?: BlogCategoryWhereUniqueInput
    update?: XOR<XOR<BlogCategoryUpdateToOneWithWhereWithoutPostsInput, BlogCategoryUpdateWithoutPostsInput>, BlogCategoryUncheckedUpdateWithoutPostsInput>
  }

  export type BlogPostTranslationUpdateManyWithoutPostNestedInput = {
    create?: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput> | BlogPostTranslationCreateWithoutPostInput[] | BlogPostTranslationUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogPostTranslationCreateOrConnectWithoutPostInput | BlogPostTranslationCreateOrConnectWithoutPostInput[]
    upsert?: BlogPostTranslationUpsertWithWhereUniqueWithoutPostInput | BlogPostTranslationUpsertWithWhereUniqueWithoutPostInput[]
    createMany?: BlogPostTranslationCreateManyPostInputEnvelope
    set?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    disconnect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    delete?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    connect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    update?: BlogPostTranslationUpdateWithWhereUniqueWithoutPostInput | BlogPostTranslationUpdateWithWhereUniqueWithoutPostInput[]
    updateMany?: BlogPostTranslationUpdateManyWithWhereWithoutPostInput | BlogPostTranslationUpdateManyWithWhereWithoutPostInput[]
    deleteMany?: BlogPostTranslationScalarWhereInput | BlogPostTranslationScalarWhereInput[]
  }

  export type BlogSlugRedirectUpdateManyWithoutPostNestedInput = {
    create?: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput> | BlogSlugRedirectCreateWithoutPostInput[] | BlogSlugRedirectUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogSlugRedirectCreateOrConnectWithoutPostInput | BlogSlugRedirectCreateOrConnectWithoutPostInput[]
    upsert?: BlogSlugRedirectUpsertWithWhereUniqueWithoutPostInput | BlogSlugRedirectUpsertWithWhereUniqueWithoutPostInput[]
    createMany?: BlogSlugRedirectCreateManyPostInputEnvelope
    set?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    disconnect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    delete?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    connect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    update?: BlogSlugRedirectUpdateWithWhereUniqueWithoutPostInput | BlogSlugRedirectUpdateWithWhereUniqueWithoutPostInput[]
    updateMany?: BlogSlugRedirectUpdateManyWithWhereWithoutPostInput | BlogSlugRedirectUpdateManyWithWhereWithoutPostInput[]
    deleteMany?: BlogSlugRedirectScalarWhereInput | BlogSlugRedirectScalarWhereInput[]
  }

  export type BlogPostTranslationUncheckedUpdateManyWithoutPostNestedInput = {
    create?: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput> | BlogPostTranslationCreateWithoutPostInput[] | BlogPostTranslationUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogPostTranslationCreateOrConnectWithoutPostInput | BlogPostTranslationCreateOrConnectWithoutPostInput[]
    upsert?: BlogPostTranslationUpsertWithWhereUniqueWithoutPostInput | BlogPostTranslationUpsertWithWhereUniqueWithoutPostInput[]
    createMany?: BlogPostTranslationCreateManyPostInputEnvelope
    set?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    disconnect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    delete?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    connect?: BlogPostTranslationWhereUniqueInput | BlogPostTranslationWhereUniqueInput[]
    update?: BlogPostTranslationUpdateWithWhereUniqueWithoutPostInput | BlogPostTranslationUpdateWithWhereUniqueWithoutPostInput[]
    updateMany?: BlogPostTranslationUpdateManyWithWhereWithoutPostInput | BlogPostTranslationUpdateManyWithWhereWithoutPostInput[]
    deleteMany?: BlogPostTranslationScalarWhereInput | BlogPostTranslationScalarWhereInput[]
  }

  export type BlogSlugRedirectUncheckedUpdateManyWithoutPostNestedInput = {
    create?: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput> | BlogSlugRedirectCreateWithoutPostInput[] | BlogSlugRedirectUncheckedCreateWithoutPostInput[]
    connectOrCreate?: BlogSlugRedirectCreateOrConnectWithoutPostInput | BlogSlugRedirectCreateOrConnectWithoutPostInput[]
    upsert?: BlogSlugRedirectUpsertWithWhereUniqueWithoutPostInput | BlogSlugRedirectUpsertWithWhereUniqueWithoutPostInput[]
    createMany?: BlogSlugRedirectCreateManyPostInputEnvelope
    set?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    disconnect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    delete?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    connect?: BlogSlugRedirectWhereUniqueInput | BlogSlugRedirectWhereUniqueInput[]
    update?: BlogSlugRedirectUpdateWithWhereUniqueWithoutPostInput | BlogSlugRedirectUpdateWithWhereUniqueWithoutPostInput[]
    updateMany?: BlogSlugRedirectUpdateManyWithWhereWithoutPostInput | BlogSlugRedirectUpdateManyWithWhereWithoutPostInput[]
    deleteMany?: BlogSlugRedirectScalarWhereInput | BlogSlugRedirectScalarWhereInput[]
  }

  export type BlogPostCreateNestedOneWithoutTranslationsInput = {
    create?: XOR<BlogPostCreateWithoutTranslationsInput, BlogPostUncheckedCreateWithoutTranslationsInput>
    connectOrCreate?: BlogPostCreateOrConnectWithoutTranslationsInput
    connect?: BlogPostWhereUniqueInput
  }

  export type BlogPostUpdateOneRequiredWithoutTranslationsNestedInput = {
    create?: XOR<BlogPostCreateWithoutTranslationsInput, BlogPostUncheckedCreateWithoutTranslationsInput>
    connectOrCreate?: BlogPostCreateOrConnectWithoutTranslationsInput
    upsert?: BlogPostUpsertWithoutTranslationsInput
    connect?: BlogPostWhereUniqueInput
    update?: XOR<XOR<BlogPostUpdateToOneWithWhereWithoutTranslationsInput, BlogPostUpdateWithoutTranslationsInput>, BlogPostUncheckedUpdateWithoutTranslationsInput>
  }

  export type BlogPostCreateNestedOneWithoutRedirectsInput = {
    create?: XOR<BlogPostCreateWithoutRedirectsInput, BlogPostUncheckedCreateWithoutRedirectsInput>
    connectOrCreate?: BlogPostCreateOrConnectWithoutRedirectsInput
    connect?: BlogPostWhereUniqueInput
  }

  export type BlogPostUpdateOneRequiredWithoutRedirectsNestedInput = {
    create?: XOR<BlogPostCreateWithoutRedirectsInput, BlogPostUncheckedCreateWithoutRedirectsInput>
    connectOrCreate?: BlogPostCreateOrConnectWithoutRedirectsInput
    upsert?: BlogPostUpsertWithoutRedirectsInput
    connect?: BlogPostWhereUniqueInput
    update?: XOR<XOR<BlogPostUpdateToOneWithWhereWithoutRedirectsInput, BlogPostUpdateWithoutRedirectsInput>, BlogPostUncheckedUpdateWithoutRedirectsInput>
  }

  export type BlogAdCreativeCreateNestedManyWithoutSlotInput = {
    create?: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput> | BlogAdCreativeCreateWithoutSlotInput[] | BlogAdCreativeUncheckedCreateWithoutSlotInput[]
    connectOrCreate?: BlogAdCreativeCreateOrConnectWithoutSlotInput | BlogAdCreativeCreateOrConnectWithoutSlotInput[]
    createMany?: BlogAdCreativeCreateManySlotInputEnvelope
    connect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
  }

  export type BlogAdCreativeUncheckedCreateNestedManyWithoutSlotInput = {
    create?: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput> | BlogAdCreativeCreateWithoutSlotInput[] | BlogAdCreativeUncheckedCreateWithoutSlotInput[]
    connectOrCreate?: BlogAdCreativeCreateOrConnectWithoutSlotInput | BlogAdCreativeCreateOrConnectWithoutSlotInput[]
    createMany?: BlogAdCreativeCreateManySlotInputEnvelope
    connect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
  }

  export type EnumBlogAdProviderFieldUpdateOperationsInput = {
    set?: $Enums.BlogAdProvider
  }

  export type NullableBigIntFieldUpdateOperationsInput = {
    set?: bigint | number | null
    increment?: bigint | number
    decrement?: bigint | number
    multiply?: bigint | number
    divide?: bigint | number
  }

  export type BlogAdCreativeUpdateManyWithoutSlotNestedInput = {
    create?: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput> | BlogAdCreativeCreateWithoutSlotInput[] | BlogAdCreativeUncheckedCreateWithoutSlotInput[]
    connectOrCreate?: BlogAdCreativeCreateOrConnectWithoutSlotInput | BlogAdCreativeCreateOrConnectWithoutSlotInput[]
    upsert?: BlogAdCreativeUpsertWithWhereUniqueWithoutSlotInput | BlogAdCreativeUpsertWithWhereUniqueWithoutSlotInput[]
    createMany?: BlogAdCreativeCreateManySlotInputEnvelope
    set?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    disconnect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    delete?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    connect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    update?: BlogAdCreativeUpdateWithWhereUniqueWithoutSlotInput | BlogAdCreativeUpdateWithWhereUniqueWithoutSlotInput[]
    updateMany?: BlogAdCreativeUpdateManyWithWhereWithoutSlotInput | BlogAdCreativeUpdateManyWithWhereWithoutSlotInput[]
    deleteMany?: BlogAdCreativeScalarWhereInput | BlogAdCreativeScalarWhereInput[]
  }

  export type BlogAdCreativeUncheckedUpdateManyWithoutSlotNestedInput = {
    create?: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput> | BlogAdCreativeCreateWithoutSlotInput[] | BlogAdCreativeUncheckedCreateWithoutSlotInput[]
    connectOrCreate?: BlogAdCreativeCreateOrConnectWithoutSlotInput | BlogAdCreativeCreateOrConnectWithoutSlotInput[]
    upsert?: BlogAdCreativeUpsertWithWhereUniqueWithoutSlotInput | BlogAdCreativeUpsertWithWhereUniqueWithoutSlotInput[]
    createMany?: BlogAdCreativeCreateManySlotInputEnvelope
    set?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    disconnect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    delete?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    connect?: BlogAdCreativeWhereUniqueInput | BlogAdCreativeWhereUniqueInput[]
    update?: BlogAdCreativeUpdateWithWhereUniqueWithoutSlotInput | BlogAdCreativeUpdateWithWhereUniqueWithoutSlotInput[]
    updateMany?: BlogAdCreativeUpdateManyWithWhereWithoutSlotInput | BlogAdCreativeUpdateManyWithWhereWithoutSlotInput[]
    deleteMany?: BlogAdCreativeScalarWhereInput | BlogAdCreativeScalarWhereInput[]
  }

  export type BlogAdSlotCreateNestedOneWithoutCreativesInput = {
    create?: XOR<BlogAdSlotCreateWithoutCreativesInput, BlogAdSlotUncheckedCreateWithoutCreativesInput>
    connectOrCreate?: BlogAdSlotCreateOrConnectWithoutCreativesInput
    connect?: BlogAdSlotWhereUniqueInput
  }

  export type BlogAdSlotUpdateOneRequiredWithoutCreativesNestedInput = {
    create?: XOR<BlogAdSlotCreateWithoutCreativesInput, BlogAdSlotUncheckedCreateWithoutCreativesInput>
    connectOrCreate?: BlogAdSlotCreateOrConnectWithoutCreativesInput
    upsert?: BlogAdSlotUpsertWithoutCreativesInput
    connect?: BlogAdSlotWhereUniqueInput
    update?: XOR<XOR<BlogAdSlotUpdateToOneWithWhereWithoutCreativesInput, BlogAdSlotUpdateWithoutCreativesInput>, BlogAdSlotUncheckedUpdateWithoutCreativesInput>
  }

  export type NestedIntFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel>
    in?: number[]
    notIn?: number[]
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntFilter<$PrismaModel> | number
  }

  export type NestedStringFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[]
    notIn?: string[]
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringFilter<$PrismaModel> | string
  }

  export type NestedStringNullableFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | null
    notIn?: string[] | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringNullableFilter<$PrismaModel> | string | null
  }

  export type NestedDateTimeFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[]
    notIn?: Date[] | string[]
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeFilter<$PrismaModel> | Date | string
  }

  export type NestedDateTimeNullableFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel> | null
    in?: Date[] | string[] | null
    notIn?: Date[] | string[] | null
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeNullableFilter<$PrismaModel> | Date | string | null
  }

  export type NestedIntWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel>
    in?: number[]
    notIn?: number[]
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntWithAggregatesFilter<$PrismaModel> | number
    _count?: NestedIntFilter<$PrismaModel>
    _avg?: NestedFloatFilter<$PrismaModel>
    _sum?: NestedIntFilter<$PrismaModel>
    _min?: NestedIntFilter<$PrismaModel>
    _max?: NestedIntFilter<$PrismaModel>
  }

  export type NestedFloatFilter<$PrismaModel = never> = {
    equals?: number | FloatFieldRefInput<$PrismaModel>
    in?: number[]
    notIn?: number[]
    lt?: number | FloatFieldRefInput<$PrismaModel>
    lte?: number | FloatFieldRefInput<$PrismaModel>
    gt?: number | FloatFieldRefInput<$PrismaModel>
    gte?: number | FloatFieldRefInput<$PrismaModel>
    not?: NestedFloatFilter<$PrismaModel> | number
  }

  export type NestedStringWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[]
    notIn?: string[]
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringWithAggregatesFilter<$PrismaModel> | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedStringFilter<$PrismaModel>
    _max?: NestedStringFilter<$PrismaModel>
  }

  export type NestedStringNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | null
    notIn?: string[] | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    search?: string
    not?: NestedStringNullableWithAggregatesFilter<$PrismaModel> | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedStringNullableFilter<$PrismaModel>
    _max?: NestedStringNullableFilter<$PrismaModel>
  }

  export type NestedIntNullableFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | null
    notIn?: number[] | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableFilter<$PrismaModel> | number | null
  }

  export type NestedDateTimeWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[]
    notIn?: Date[] | string[]
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeWithAggregatesFilter<$PrismaModel> | Date | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedDateTimeFilter<$PrismaModel>
    _max?: NestedDateTimeFilter<$PrismaModel>
  }

  export type NestedDateTimeNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel> | null
    in?: Date[] | string[] | null
    notIn?: Date[] | string[] | null
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeNullableWithAggregatesFilter<$PrismaModel> | Date | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedDateTimeNullableFilter<$PrismaModel>
    _max?: NestedDateTimeNullableFilter<$PrismaModel>
  }

  export type NestedBigIntFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    in?: bigint[] | number[]
    notIn?: bigint[] | number[]
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntFilter<$PrismaModel> | bigint | number
  }

  export type NestedEnumBlogPostStatusFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogPostStatus | EnumBlogPostStatusFieldRefInput<$PrismaModel>
    in?: $Enums.BlogPostStatus[]
    notIn?: $Enums.BlogPostStatus[]
    not?: NestedEnumBlogPostStatusFilter<$PrismaModel> | $Enums.BlogPostStatus
  }

  export type NestedBoolFilter<$PrismaModel = never> = {
    equals?: boolean | BooleanFieldRefInput<$PrismaModel>
    not?: NestedBoolFilter<$PrismaModel> | boolean
  }

  export type NestedBigIntWithAggregatesFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    in?: bigint[] | number[]
    notIn?: bigint[] | number[]
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntWithAggregatesFilter<$PrismaModel> | bigint | number
    _count?: NestedIntFilter<$PrismaModel>
    _avg?: NestedFloatFilter<$PrismaModel>
    _sum?: NestedBigIntFilter<$PrismaModel>
    _min?: NestedBigIntFilter<$PrismaModel>
    _max?: NestedBigIntFilter<$PrismaModel>
  }

  export type NestedIntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | null
    notIn?: number[] | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableWithAggregatesFilter<$PrismaModel> | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedIntNullableFilter<$PrismaModel>
    _max?: NestedIntNullableFilter<$PrismaModel>
  }

  export type NestedFloatNullableFilter<$PrismaModel = never> = {
    equals?: number | FloatFieldRefInput<$PrismaModel> | null
    in?: number[] | null
    notIn?: number[] | null
    lt?: number | FloatFieldRefInput<$PrismaModel>
    lte?: number | FloatFieldRefInput<$PrismaModel>
    gt?: number | FloatFieldRefInput<$PrismaModel>
    gte?: number | FloatFieldRefInput<$PrismaModel>
    not?: NestedFloatNullableFilter<$PrismaModel> | number | null
  }

  export type NestedEnumBlogPostStatusWithAggregatesFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogPostStatus | EnumBlogPostStatusFieldRefInput<$PrismaModel>
    in?: $Enums.BlogPostStatus[]
    notIn?: $Enums.BlogPostStatus[]
    not?: NestedEnumBlogPostStatusWithAggregatesFilter<$PrismaModel> | $Enums.BlogPostStatus
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedEnumBlogPostStatusFilter<$PrismaModel>
    _max?: NestedEnumBlogPostStatusFilter<$PrismaModel>
  }

  export type NestedBoolWithAggregatesFilter<$PrismaModel = never> = {
    equals?: boolean | BooleanFieldRefInput<$PrismaModel>
    not?: NestedBoolWithAggregatesFilter<$PrismaModel> | boolean
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedBoolFilter<$PrismaModel>
    _max?: NestedBoolFilter<$PrismaModel>
  }

  export type NestedEnumBlogAdProviderFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogAdProvider | EnumBlogAdProviderFieldRefInput<$PrismaModel>
    in?: $Enums.BlogAdProvider[]
    notIn?: $Enums.BlogAdProvider[]
    not?: NestedEnumBlogAdProviderFilter<$PrismaModel> | $Enums.BlogAdProvider
  }

  export type NestedBigIntNullableFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel> | null
    in?: bigint[] | number[] | null
    notIn?: bigint[] | number[] | null
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntNullableFilter<$PrismaModel> | bigint | number | null
  }

  export type NestedEnumBlogAdProviderWithAggregatesFilter<$PrismaModel = never> = {
    equals?: $Enums.BlogAdProvider | EnumBlogAdProviderFieldRefInput<$PrismaModel>
    in?: $Enums.BlogAdProvider[]
    notIn?: $Enums.BlogAdProvider[]
    not?: NestedEnumBlogAdProviderWithAggregatesFilter<$PrismaModel> | $Enums.BlogAdProvider
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedEnumBlogAdProviderFilter<$PrismaModel>
    _max?: NestedEnumBlogAdProviderFilter<$PrismaModel>
  }

  export type NestedBigIntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: bigint | number | BigIntFieldRefInput<$PrismaModel> | null
    in?: bigint[] | number[] | null
    notIn?: bigint[] | number[] | null
    lt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    lte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gt?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    gte?: bigint | number | BigIntFieldRefInput<$PrismaModel>
    not?: NestedBigIntNullableWithAggregatesFilter<$PrismaModel> | bigint | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedBigIntNullableFilter<$PrismaModel>
    _min?: NestedBigIntNullableFilter<$PrismaModel>
    _max?: NestedBigIntNullableFilter<$PrismaModel>
  }

  export type BlogPostCreateWithoutCategoryInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    translations?: BlogPostTranslationCreateNestedManyWithoutPostInput
    redirects?: BlogSlugRedirectCreateNestedManyWithoutPostInput
  }

  export type BlogPostUncheckedCreateWithoutCategoryInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    translations?: BlogPostTranslationUncheckedCreateNestedManyWithoutPostInput
    redirects?: BlogSlugRedirectUncheckedCreateNestedManyWithoutPostInput
  }

  export type BlogPostCreateOrConnectWithoutCategoryInput = {
    where: BlogPostWhereUniqueInput
    create: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput>
  }

  export type BlogPostCreateManyCategoryInputEnvelope = {
    data: BlogPostCreateManyCategoryInput | BlogPostCreateManyCategoryInput[]
    skipDuplicates?: boolean
  }

  export type BlogPostUpsertWithWhereUniqueWithoutCategoryInput = {
    where: BlogPostWhereUniqueInput
    update: XOR<BlogPostUpdateWithoutCategoryInput, BlogPostUncheckedUpdateWithoutCategoryInput>
    create: XOR<BlogPostCreateWithoutCategoryInput, BlogPostUncheckedCreateWithoutCategoryInput>
  }

  export type BlogPostUpdateWithWhereUniqueWithoutCategoryInput = {
    where: BlogPostWhereUniqueInput
    data: XOR<BlogPostUpdateWithoutCategoryInput, BlogPostUncheckedUpdateWithoutCategoryInput>
  }

  export type BlogPostUpdateManyWithWhereWithoutCategoryInput = {
    where: BlogPostScalarWhereInput
    data: XOR<BlogPostUpdateManyMutationInput, BlogPostUncheckedUpdateManyWithoutCategoryInput>
  }

  export type BlogPostScalarWhereInput = {
    AND?: BlogPostScalarWhereInput | BlogPostScalarWhereInput[]
    OR?: BlogPostScalarWhereInput[]
    NOT?: BlogPostScalarWhereInput | BlogPostScalarWhereInput[]
    id?: BigIntFilter<"BlogPost"> | bigint | number
    categoryId?: IntNullableFilter<"BlogPost"> | number | null
    status?: EnumBlogPostStatusFilter<"BlogPost"> | $Enums.BlogPostStatus
    featured?: BoolFilter<"BlogPost"> | boolean
    coverUrl?: StringNullableFilter<"BlogPost"> | string | null
    coverWidth?: IntNullableFilter<"BlogPost"> | number | null
    coverHeight?: IntNullableFilter<"BlogPost"> | number | null
    authorUserId?: BigIntFilter<"BlogPost"> | bigint | number
    authorName?: StringFilter<"BlogPost"> | string
    publishedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
    version?: IntFilter<"BlogPost"> | number
    viewsTotal?: BigIntFilter<"BlogPost"> | bigint | number
    createdBy?: BigIntFilter<"BlogPost"> | bigint | number
    updatedBy?: BigIntFilter<"BlogPost"> | bigint | number
    createdAt?: DateTimeFilter<"BlogPost"> | Date | string
    updatedAt?: DateTimeFilter<"BlogPost"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogPost"> | Date | string | null
  }

  export type BlogCategoryCreateWithoutPostsInput = {
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn?: string | null
    descriptionAr?: string | null
    sortOrder?: number
    postsCount?: number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogCategoryUncheckedCreateWithoutPostsInput = {
    id?: number
    slug: string
    nameEn: string
    nameAr: string
    descriptionEn?: string | null
    descriptionAr?: string | null
    sortOrder?: number
    postsCount?: number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogCategoryCreateOrConnectWithoutPostsInput = {
    where: BlogCategoryWhereUniqueInput
    create: XOR<BlogCategoryCreateWithoutPostsInput, BlogCategoryUncheckedCreateWithoutPostsInput>
  }

  export type BlogPostTranslationCreateWithoutPostInput = {
    id?: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
  }

  export type BlogPostTranslationUncheckedCreateWithoutPostInput = {
    id?: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
  }

  export type BlogPostTranslationCreateOrConnectWithoutPostInput = {
    where: BlogPostTranslationWhereUniqueInput
    create: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput>
  }

  export type BlogPostTranslationCreateManyPostInputEnvelope = {
    data: BlogPostTranslationCreateManyPostInput | BlogPostTranslationCreateManyPostInput[]
    skipDuplicates?: boolean
  }

  export type BlogSlugRedirectCreateWithoutPostInput = {
    locale: string
    oldSlug: string
    createdAt?: Date | string
  }

  export type BlogSlugRedirectUncheckedCreateWithoutPostInput = {
    locale: string
    oldSlug: string
    createdAt?: Date | string
  }

  export type BlogSlugRedirectCreateOrConnectWithoutPostInput = {
    where: BlogSlugRedirectWhereUniqueInput
    create: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput>
  }

  export type BlogSlugRedirectCreateManyPostInputEnvelope = {
    data: BlogSlugRedirectCreateManyPostInput | BlogSlugRedirectCreateManyPostInput[]
    skipDuplicates?: boolean
  }

  export type BlogCategoryUpsertWithoutPostsInput = {
    update: XOR<BlogCategoryUpdateWithoutPostsInput, BlogCategoryUncheckedUpdateWithoutPostsInput>
    create: XOR<BlogCategoryCreateWithoutPostsInput, BlogCategoryUncheckedCreateWithoutPostsInput>
    where?: BlogCategoryWhereInput
  }

  export type BlogCategoryUpdateToOneWithWhereWithoutPostsInput = {
    where?: BlogCategoryWhereInput
    data: XOR<BlogCategoryUpdateWithoutPostsInput, BlogCategoryUncheckedUpdateWithoutPostsInput>
  }

  export type BlogCategoryUpdateWithoutPostsInput = {
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogCategoryUncheckedUpdateWithoutPostsInput = {
    id?: IntFieldUpdateOperationsInput | number
    slug?: StringFieldUpdateOperationsInput | string
    nameEn?: StringFieldUpdateOperationsInput | string
    nameAr?: StringFieldUpdateOperationsInput | string
    descriptionEn?: NullableStringFieldUpdateOperationsInput | string | null
    descriptionAr?: NullableStringFieldUpdateOperationsInput | string | null
    sortOrder?: IntFieldUpdateOperationsInput | number
    postsCount?: IntFieldUpdateOperationsInput | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostTranslationUpsertWithWhereUniqueWithoutPostInput = {
    where: BlogPostTranslationWhereUniqueInput
    update: XOR<BlogPostTranslationUpdateWithoutPostInput, BlogPostTranslationUncheckedUpdateWithoutPostInput>
    create: XOR<BlogPostTranslationCreateWithoutPostInput, BlogPostTranslationUncheckedCreateWithoutPostInput>
  }

  export type BlogPostTranslationUpdateWithWhereUniqueWithoutPostInput = {
    where: BlogPostTranslationWhereUniqueInput
    data: XOR<BlogPostTranslationUpdateWithoutPostInput, BlogPostTranslationUncheckedUpdateWithoutPostInput>
  }

  export type BlogPostTranslationUpdateManyWithWhereWithoutPostInput = {
    where: BlogPostTranslationScalarWhereInput
    data: XOR<BlogPostTranslationUpdateManyMutationInput, BlogPostTranslationUncheckedUpdateManyWithoutPostInput>
  }

  export type BlogPostTranslationScalarWhereInput = {
    AND?: BlogPostTranslationScalarWhereInput | BlogPostTranslationScalarWhereInput[]
    OR?: BlogPostTranslationScalarWhereInput[]
    NOT?: BlogPostTranslationScalarWhereInput | BlogPostTranslationScalarWhereInput[]
    id?: BigIntFilter<"BlogPostTranslation"> | bigint | number
    postId?: BigIntFilter<"BlogPostTranslation"> | bigint | number
    locale?: StringFilter<"BlogPostTranslation"> | string
    slug?: StringFilter<"BlogPostTranslation"> | string
    title?: StringFilter<"BlogPostTranslation"> | string
    excerpt?: StringFilter<"BlogPostTranslation"> | string
    metaTitle?: StringNullableFilter<"BlogPostTranslation"> | string | null
    metaDescription?: StringNullableFilter<"BlogPostTranslation"> | string | null
    coverAlt?: StringNullableFilter<"BlogPostTranslation"> | string | null
    contentJson?: StringFilter<"BlogPostTranslation"> | string
    contentHtml?: StringFilter<"BlogPostTranslation"> | string
    faqJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    tocJson?: StringNullableFilter<"BlogPostTranslation"> | string | null
    wordCount?: IntFilter<"BlogPostTranslation"> | number
    readingMinutes?: IntFilter<"BlogPostTranslation"> | number
    status?: EnumBlogPostStatusFilter<"BlogPostTranslation"> | $Enums.BlogPostStatus
    publishedAt?: DateTimeNullableFilter<"BlogPostTranslation"> | Date | string | null
    categoryId?: IntNullableFilter<"BlogPostTranslation"> | number | null
    updatedAt?: DateTimeFilter<"BlogPostTranslation"> | Date | string
  }

  export type BlogSlugRedirectUpsertWithWhereUniqueWithoutPostInput = {
    where: BlogSlugRedirectWhereUniqueInput
    update: XOR<BlogSlugRedirectUpdateWithoutPostInput, BlogSlugRedirectUncheckedUpdateWithoutPostInput>
    create: XOR<BlogSlugRedirectCreateWithoutPostInput, BlogSlugRedirectUncheckedCreateWithoutPostInput>
  }

  export type BlogSlugRedirectUpdateWithWhereUniqueWithoutPostInput = {
    where: BlogSlugRedirectWhereUniqueInput
    data: XOR<BlogSlugRedirectUpdateWithoutPostInput, BlogSlugRedirectUncheckedUpdateWithoutPostInput>
  }

  export type BlogSlugRedirectUpdateManyWithWhereWithoutPostInput = {
    where: BlogSlugRedirectScalarWhereInput
    data: XOR<BlogSlugRedirectUpdateManyMutationInput, BlogSlugRedirectUncheckedUpdateManyWithoutPostInput>
  }

  export type BlogSlugRedirectScalarWhereInput = {
    AND?: BlogSlugRedirectScalarWhereInput | BlogSlugRedirectScalarWhereInput[]
    OR?: BlogSlugRedirectScalarWhereInput[]
    NOT?: BlogSlugRedirectScalarWhereInput | BlogSlugRedirectScalarWhereInput[]
    locale?: StringFilter<"BlogSlugRedirect"> | string
    oldSlug?: StringFilter<"BlogSlugRedirect"> | string
    postId?: BigIntFilter<"BlogSlugRedirect"> | bigint | number
    createdAt?: DateTimeFilter<"BlogSlugRedirect"> | Date | string
  }

  export type BlogPostCreateWithoutTranslationsInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    category?: BlogCategoryCreateNestedOneWithoutPostsInput
    redirects?: BlogSlugRedirectCreateNestedManyWithoutPostInput
  }

  export type BlogPostUncheckedCreateWithoutTranslationsInput = {
    id?: bigint | number
    categoryId?: number | null
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    redirects?: BlogSlugRedirectUncheckedCreateNestedManyWithoutPostInput
  }

  export type BlogPostCreateOrConnectWithoutTranslationsInput = {
    where: BlogPostWhereUniqueInput
    create: XOR<BlogPostCreateWithoutTranslationsInput, BlogPostUncheckedCreateWithoutTranslationsInput>
  }

  export type BlogPostUpsertWithoutTranslationsInput = {
    update: XOR<BlogPostUpdateWithoutTranslationsInput, BlogPostUncheckedUpdateWithoutTranslationsInput>
    create: XOR<BlogPostCreateWithoutTranslationsInput, BlogPostUncheckedCreateWithoutTranslationsInput>
    where?: BlogPostWhereInput
  }

  export type BlogPostUpdateToOneWithWhereWithoutTranslationsInput = {
    where?: BlogPostWhereInput
    data: XOR<BlogPostUpdateWithoutTranslationsInput, BlogPostUncheckedUpdateWithoutTranslationsInput>
  }

  export type BlogPostUpdateWithoutTranslationsInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    category?: BlogCategoryUpdateOneWithoutPostsNestedInput
    redirects?: BlogSlugRedirectUpdateManyWithoutPostNestedInput
  }

  export type BlogPostUncheckedUpdateWithoutTranslationsInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    redirects?: BlogSlugRedirectUncheckedUpdateManyWithoutPostNestedInput
  }

  export type BlogPostCreateWithoutRedirectsInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    category?: BlogCategoryCreateNestedOneWithoutPostsInput
    translations?: BlogPostTranslationCreateNestedManyWithoutPostInput
  }

  export type BlogPostUncheckedCreateWithoutRedirectsInput = {
    id?: bigint | number
    categoryId?: number | null
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
    translations?: BlogPostTranslationUncheckedCreateNestedManyWithoutPostInput
  }

  export type BlogPostCreateOrConnectWithoutRedirectsInput = {
    where: BlogPostWhereUniqueInput
    create: XOR<BlogPostCreateWithoutRedirectsInput, BlogPostUncheckedCreateWithoutRedirectsInput>
  }

  export type BlogPostUpsertWithoutRedirectsInput = {
    update: XOR<BlogPostUpdateWithoutRedirectsInput, BlogPostUncheckedUpdateWithoutRedirectsInput>
    create: XOR<BlogPostCreateWithoutRedirectsInput, BlogPostUncheckedCreateWithoutRedirectsInput>
    where?: BlogPostWhereInput
  }

  export type BlogPostUpdateToOneWithWhereWithoutRedirectsInput = {
    where?: BlogPostWhereInput
    data: XOR<BlogPostUpdateWithoutRedirectsInput, BlogPostUncheckedUpdateWithoutRedirectsInput>
  }

  export type BlogPostUpdateWithoutRedirectsInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    category?: BlogCategoryUpdateOneWithoutPostsNestedInput
    translations?: BlogPostTranslationUpdateManyWithoutPostNestedInput
  }

  export type BlogPostUncheckedUpdateWithoutRedirectsInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    translations?: BlogPostTranslationUncheckedUpdateManyWithoutPostNestedInput
  }

  export type BlogAdCreativeCreateWithoutSlotInput = {
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogAdCreativeUncheckedCreateWithoutSlotInput = {
    id?: number
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogAdCreativeCreateOrConnectWithoutSlotInput = {
    where: BlogAdCreativeWhereUniqueInput
    create: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput>
  }

  export type BlogAdCreativeCreateManySlotInputEnvelope = {
    data: BlogAdCreativeCreateManySlotInput | BlogAdCreativeCreateManySlotInput[]
    skipDuplicates?: boolean
  }

  export type BlogAdCreativeUpsertWithWhereUniqueWithoutSlotInput = {
    where: BlogAdCreativeWhereUniqueInput
    update: XOR<BlogAdCreativeUpdateWithoutSlotInput, BlogAdCreativeUncheckedUpdateWithoutSlotInput>
    create: XOR<BlogAdCreativeCreateWithoutSlotInput, BlogAdCreativeUncheckedCreateWithoutSlotInput>
  }

  export type BlogAdCreativeUpdateWithWhereUniqueWithoutSlotInput = {
    where: BlogAdCreativeWhereUniqueInput
    data: XOR<BlogAdCreativeUpdateWithoutSlotInput, BlogAdCreativeUncheckedUpdateWithoutSlotInput>
  }

  export type BlogAdCreativeUpdateManyWithWhereWithoutSlotInput = {
    where: BlogAdCreativeScalarWhereInput
    data: XOR<BlogAdCreativeUpdateManyMutationInput, BlogAdCreativeUncheckedUpdateManyWithoutSlotInput>
  }

  export type BlogAdCreativeScalarWhereInput = {
    AND?: BlogAdCreativeScalarWhereInput | BlogAdCreativeScalarWhereInput[]
    OR?: BlogAdCreativeScalarWhereInput[]
    NOT?: BlogAdCreativeScalarWhereInput | BlogAdCreativeScalarWhereInput[]
    id?: IntFilter<"BlogAdCreative"> | number
    slotId?: IntFilter<"BlogAdCreative"> | number
    name?: StringFilter<"BlogAdCreative"> | string
    imageUrl?: StringFilter<"BlogAdCreative"> | string
    mobileImageUrl?: StringNullableFilter<"BlogAdCreative"> | string | null
    linkUrl?: StringFilter<"BlogAdCreative"> | string
    alt?: StringFilter<"BlogAdCreative"> | string
    weight?: IntFilter<"BlogAdCreative"> | number
    startsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    endsAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
    active?: BoolFilter<"BlogAdCreative"> | boolean
    createdAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    updatedAt?: DateTimeFilter<"BlogAdCreative"> | Date | string
    deletedAt?: DateTimeNullableFilter<"BlogAdCreative"> | Date | string | null
  }

  export type BlogAdSlotCreateWithoutCreativesInput = {
    slotKey: string
    provider?: $Enums.BlogAdProvider
    adsenseSlotId?: string | null
    updatedBy?: bigint | number | null
    updatedAt?: Date | string
  }

  export type BlogAdSlotUncheckedCreateWithoutCreativesInput = {
    id?: number
    slotKey: string
    provider?: $Enums.BlogAdProvider
    adsenseSlotId?: string | null
    updatedBy?: bigint | number | null
    updatedAt?: Date | string
  }

  export type BlogAdSlotCreateOrConnectWithoutCreativesInput = {
    where: BlogAdSlotWhereUniqueInput
    create: XOR<BlogAdSlotCreateWithoutCreativesInput, BlogAdSlotUncheckedCreateWithoutCreativesInput>
  }

  export type BlogAdSlotUpsertWithoutCreativesInput = {
    update: XOR<BlogAdSlotUpdateWithoutCreativesInput, BlogAdSlotUncheckedUpdateWithoutCreativesInput>
    create: XOR<BlogAdSlotCreateWithoutCreativesInput, BlogAdSlotUncheckedCreateWithoutCreativesInput>
    where?: BlogAdSlotWhereInput
  }

  export type BlogAdSlotUpdateToOneWithWhereWithoutCreativesInput = {
    where?: BlogAdSlotWhereInput
    data: XOR<BlogAdSlotUpdateWithoutCreativesInput, BlogAdSlotUncheckedUpdateWithoutCreativesInput>
  }

  export type BlogAdSlotUpdateWithoutCreativesInput = {
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogAdSlotUncheckedUpdateWithoutCreativesInput = {
    id?: IntFieldUpdateOperationsInput | number
    slotKey?: StringFieldUpdateOperationsInput | string
    provider?: EnumBlogAdProviderFieldUpdateOperationsInput | $Enums.BlogAdProvider
    adsenseSlotId?: NullableStringFieldUpdateOperationsInput | string | null
    updatedBy?: NullableBigIntFieldUpdateOperationsInput | bigint | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogPostCreateManyCategoryInput = {
    id?: bigint | number
    status?: $Enums.BlogPostStatus
    featured?: boolean
    coverUrl?: string | null
    coverWidth?: number | null
    coverHeight?: number | null
    authorUserId: bigint | number
    authorName: string
    publishedAt?: Date | string | null
    version?: number
    viewsTotal?: bigint | number
    createdBy: bigint | number
    updatedBy: bigint | number
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogPostUpdateWithoutCategoryInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    translations?: BlogPostTranslationUpdateManyWithoutPostNestedInput
    redirects?: BlogSlugRedirectUpdateManyWithoutPostNestedInput
  }

  export type BlogPostUncheckedUpdateWithoutCategoryInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    translations?: BlogPostTranslationUncheckedUpdateManyWithoutPostNestedInput
    redirects?: BlogSlugRedirectUncheckedUpdateManyWithoutPostNestedInput
  }

  export type BlogPostUncheckedUpdateManyWithoutCategoryInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    featured?: BoolFieldUpdateOperationsInput | boolean
    coverUrl?: NullableStringFieldUpdateOperationsInput | string | null
    coverWidth?: NullableIntFieldUpdateOperationsInput | number | null
    coverHeight?: NullableIntFieldUpdateOperationsInput | number | null
    authorUserId?: BigIntFieldUpdateOperationsInput | bigint | number
    authorName?: StringFieldUpdateOperationsInput | string
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    version?: IntFieldUpdateOperationsInput | number
    viewsTotal?: BigIntFieldUpdateOperationsInput | bigint | number
    createdBy?: BigIntFieldUpdateOperationsInput | bigint | number
    updatedBy?: BigIntFieldUpdateOperationsInput | bigint | number
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogPostTranslationCreateManyPostInput = {
    id?: bigint | number
    locale: string
    slug: string
    title: string
    excerpt: string
    metaTitle?: string | null
    metaDescription?: string | null
    coverAlt?: string | null
    contentJson: string
    contentHtml: string
    faqJson?: string | null
    tocJson?: string | null
    wordCount?: number
    readingMinutes?: number
    status?: $Enums.BlogPostStatus
    publishedAt?: Date | string | null
    categoryId?: number | null
    updatedAt?: Date | string
  }

  export type BlogSlugRedirectCreateManyPostInput = {
    locale: string
    oldSlug: string
    createdAt?: Date | string
  }

  export type BlogPostTranslationUpdateWithoutPostInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogPostTranslationUncheckedUpdateWithoutPostInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogPostTranslationUncheckedUpdateManyWithoutPostInput = {
    id?: BigIntFieldUpdateOperationsInput | bigint | number
    locale?: StringFieldUpdateOperationsInput | string
    slug?: StringFieldUpdateOperationsInput | string
    title?: StringFieldUpdateOperationsInput | string
    excerpt?: StringFieldUpdateOperationsInput | string
    metaTitle?: NullableStringFieldUpdateOperationsInput | string | null
    metaDescription?: NullableStringFieldUpdateOperationsInput | string | null
    coverAlt?: NullableStringFieldUpdateOperationsInput | string | null
    contentJson?: StringFieldUpdateOperationsInput | string
    contentHtml?: StringFieldUpdateOperationsInput | string
    faqJson?: NullableStringFieldUpdateOperationsInput | string | null
    tocJson?: NullableStringFieldUpdateOperationsInput | string | null
    wordCount?: IntFieldUpdateOperationsInput | number
    readingMinutes?: IntFieldUpdateOperationsInput | number
    status?: EnumBlogPostStatusFieldUpdateOperationsInput | $Enums.BlogPostStatus
    publishedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    categoryId?: NullableIntFieldUpdateOperationsInput | number | null
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectUpdateWithoutPostInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectUncheckedUpdateWithoutPostInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogSlugRedirectUncheckedUpdateManyWithoutPostInput = {
    locale?: StringFieldUpdateOperationsInput | string
    oldSlug?: StringFieldUpdateOperationsInput | string
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type BlogAdCreativeCreateManySlotInput = {
    id?: number
    name: string
    imageUrl: string
    mobileImageUrl?: string | null
    linkUrl: string
    alt: string
    weight?: number
    startsAt?: Date | string | null
    endsAt?: Date | string | null
    active?: boolean
    createdAt?: Date | string
    updatedAt?: Date | string
    deletedAt?: Date | string | null
  }

  export type BlogAdCreativeUpdateWithoutSlotInput = {
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogAdCreativeUncheckedUpdateWithoutSlotInput = {
    id?: IntFieldUpdateOperationsInput | number
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }

  export type BlogAdCreativeUncheckedUpdateManyWithoutSlotInput = {
    id?: IntFieldUpdateOperationsInput | number
    name?: StringFieldUpdateOperationsInput | string
    imageUrl?: StringFieldUpdateOperationsInput | string
    mobileImageUrl?: NullableStringFieldUpdateOperationsInput | string | null
    linkUrl?: StringFieldUpdateOperationsInput | string
    alt?: StringFieldUpdateOperationsInput | string
    weight?: IntFieldUpdateOperationsInput | number
    startsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    endsAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
    active?: BoolFieldUpdateOperationsInput | boolean
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
    deletedAt?: NullableDateTimeFieldUpdateOperationsInput | Date | string | null
  }



  /**
   * Batch Payload for updateMany & deleteMany & createMany
   */

  export type BatchPayload = {
    count: number
  }

  /**
   * DMMF
   */
  export const dmmf: runtime.BaseDMMF
}