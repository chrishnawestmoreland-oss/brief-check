export interface CartItem {
  sku: string;
  qty: number;
}

const carts = new Map<string, CartItem[]>();

export function addItem(userId: string, item: CartItem): CartItem[] {
  const cart = carts.get(userId) ?? [];
  cart.push(item);
  carts.set(userId, cart);
  return cart;
}

export function getCart(userId: string): CartItem[] {
  return carts.get(userId) ?? [];
}
