# Écrire ce qu'on veut dans un workflow

Un workflow est une classe TypeScript. Ce que le schéma ne propose pas, vous l'écrivez.

## 1. Ouvrir le code

Ouvrez le workflow et choisissez la vue **Code**.

## 2. Écrire une étape

Mettez tout ce qui a un effet dans une méthode marquée `@Step()` : une bibliothèque, une boucle, une requête.

```ts
@Step()
async total(prices: number[]) {
  return prices.reduce((sum, price) => sum + price, 0);
}
```

## 3. Lire et écrire une table

Prenez la base dans le constructeur, sous `WORKFLOW_DB` : dans une étape, elle écrit dans la transaction de l'étape. Le workflow figure dans les `providers` de son module, comme les autres.

```ts
@Workflow({
  slug: "create-order",
  trigger: { type: "http" },
  route: { method: "POST", path: "/orders" },
  input: createOrderInput, // { product_id, quantity }
  oneAtATime: "product_id",
})
export class CreateOrderWorkflow implements WorkflowRun<Input> {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: Input) {
    const product = await this.product(input);
    if (product.stock < input.quantity) {
      throw new WorkflowError(409, "Not enough stock");
    }
    return this.save(input);
  }

  @Step()
  async product(input: Input) {
    const [product] = await this.db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, input.product_id));
    if (!product) throw new WorkflowError(404, "Unknown product");
    return product;
  }

  @Step({ transactional: true })
  async save(input: Input) {
    const [order] = await this.db.insert(ordersTable).values(input).returning();
    return order;
  }
}
```

`productsTable`, `ordersTable` et `Db` viennent de `@repo/db`, `eq` de `drizzle-orm`, `Workflow` et `WorkflowRun` de `#src/workflows/workflow.decorator`, `WORKFLOW_DB` de `#src/workflows/workflows.module`, `Step` et `WorkflowError` de `@repo/workflow`, `Inject` de `@nestjs/common`. `createOrderInput` est le schéma Zod de l'entrée, et `Input` son type.

`oneAtATime` fait passer les commandes d'un même produit l'une après l'autre : sans lui, deux runs pourraient lire le même stock. Il ne vaut que pour un seul workflow : voir [les réglages](../reference/workflows.md).

## 4. Revenir au schéma

Les trois vues montrent le même fichier. Ce que le schéma ne reconnaît pas reste une ligne **Code**.

Hors d'une étape, le code rejoue quand un run reprend : gardez l'heure, les tirages et les appels dans des étapes.

## Ensuite

- [La vue Code](../code-view.md)
