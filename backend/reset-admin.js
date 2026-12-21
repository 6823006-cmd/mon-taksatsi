
const bcrypt = require("bcryptjs");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question("New admin password: ", (password) => {
    if (password.length < 8) {
        console.log("Нууц үг хамгийн багадаа 8 тэмдэгттэй байна.");
        rl.close();
        return;
    }

    const hash = bcrypt.hashSync(password, 12);
    const envPath = path.join(__dirname, ".env");

    let content = fs.readFileSync(envPath, "utf8");

    if (/^ADMIN_PASSWORD_HASH=.*$/m.test(content)) {
        content = content.replace(
            /^ADMIN_PASSWORD_HASH=.*$/m,
            () => `ADMIN_PASSWORD_HASH=${hash}`
        );
    } else {
        content += `\nADMIN_PASSWORD_HASH=${hash}\n`;
    }

    fs.writeFileSync(envPath, content, "utf8");

    console.log("HASH LENGTH:", hash.length);
    console.log(
        "HASH FORMAT:",
        /^\$2[aby]\$\d{2}\$/.test(hash)
    );
    console.log(
        "PASSWORD MATCH:",
        bcrypt.compareSync(password, hash)
    );
    console.log("ADMIN HASH SAVED");

    rl.close();
});
