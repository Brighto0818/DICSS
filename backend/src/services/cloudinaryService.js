
const cloudinary = require("../config/cloudinary");

const uploadProductImageToCloudinary = file => {
    return new Promise((resolve, reject) => {
        if (!file || !file.buffer) {
            return reject(new Error("No valid image file was provided."));
        }

        const stream = cloudinary.uploader.upload_stream(
            {
                folder: "dicss/products",
                resource_type: "image",
                allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"]
            },
            (error, result) => {
                if (error) return reject(error);

                resolve({
                    image_url: result.secure_url,
                    image_public_id: result.public_id
                });
            }
        );

        stream.end(file.buffer);
    });
};

const deleteProductImageFromCloudinary = async publicId => {
    if (!publicId) return null;

    return cloudinary.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true
    });
};

module.exports = {
    uploadProductImageToCloudinary,
    deleteProductImageFromCloudinary
};
