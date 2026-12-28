
const multer = require("multer");

const allowedMimeTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif"
]);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        if (!allowedMimeTypes.has(file.mimetype)) {
            return callback(
                new Error("Only JPEG, PNG, WebP and GIF images are allowed.")
            );
        }

        callback(null, true);
    }
});

const uploadProductImage = (req, res, next) => {
    upload.single("product_image")(req, res, error => {
        if (!error) return next();

        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({
                    success: false,
                    message: "Image is too large. Maximum allowed size is 5 MB."
                });
            }

            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(400).json({
            success: false,
            message: error.message || "Unable to process the uploaded image."
        });
    });
};

module.exports = { uploadProductImage };
