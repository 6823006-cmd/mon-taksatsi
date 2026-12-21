
const ORDERS_KEY = "mon_taksatsi_orders";

export function getOrders() {
    try {
        const data = JSON.parse(
            localStorage.getItem(ORDERS_KEY) || "[]"
        );

        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
}

export function createOrder(customer, cart) {
    if (!Array.isArray(cart) || cart.length === 0) {
        throw new Error("Сагс хоосон байна.");
    }

    const order = {
        id: crypto.randomUUID(),
        orderNumber: "MT-" +
            Date.now().toString(36).toUpperCase() +
            "-" +
            Math.random().toString(36).slice(2, 6).toUpperCase(),
        customer: {
            name: customer.name,
            phone: customer.phone,
            address: customer.address,
            note: customer.note || ""
        },
        items: cart.map(item => ({
            id: item.id,
            name: item.name,
            quantity: Number(item.quantity),
            price: Number(item.price) || 0
        })),
        total: cart.reduce(
            (sum, item) =>
                sum +
                (Number(item.price) || 0) *
                Number(item.quantity),
            0
        ),
        status: "Шинэ",
        createdAt: new Date().toISOString()
    };

    const orders = getOrders();
    orders.unshift(order);

    localStorage.setItem(
        ORDERS_KEY,
        JSON.stringify(orders)
    );

    return order;
}
