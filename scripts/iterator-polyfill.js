function* g() { yield 1; }
const iteratorBase = Object.getPrototypeOf(Object.getPrototypeOf(g()));

if (!iteratorBase.take) {
    iteratorBase.take = function (limit) {
        const it = this;
        let i = 0;
        const res = {
            next() {
                if (i++ >= limit) return { value: undefined, done: true };
                return it.next();
            },
            [Symbol.iterator]() {
                return this;
            },
            return(value) {
                it.return?.(value);
                return { value, done: true };
            },
            throw(value) {
                return it.throw?.(value) ?? { value: undefined, done: true };
            },
        };
        Object.setPrototypeOf(res, iteratorBase);
        return res;
    };
}

if (!iteratorBase.toArray) {
    iteratorBase.toArray = function () {
        return [...this];
    };
}

if (!iteratorBase.some) {
    iteratorBase.some = function (fn) {
        for (const item of this) {
            if (fn(item)) return true;
        }
        return false;
    };
}

if (!iteratorBase.every) {
    iteratorBase.every = function (fn) {
        for (const item of this) {
            if (!fn(item)) return false;
        }
        return true;
    };
}

export {};
