import { Response } from 'express';
import prisma from '../config/prisma';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.middleware';
import { createNotification } from '../utils/notification.utils';

// Get products for current customer (their selections)
export const getProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (req.userRole === 'CUSTOMER') {
      const selections = await prisma.customerProduct.findMany({
        where: { userId: req.userId },
        include: {
          product: {
            include: {
              user: {
                select: { name: true, email: true }
              }
            }
          }
        },
        // Removed orderBy to prevent MongoDB memory limit errors
      });

      // Map to a flatter structure for the frontend
      const products = selections.map(s => ({
        id: s.id,
        productId: s.productId,
        name: s.product.name,
        description: s.product.description,
        price: s.product.price,
        sellPrice: s.product.sellPrice,
        quantity: s.quantity, // Customer's selected quantity
        adminTotalQuantity: s.product.quantity,
        status: s.status,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));

      res.json({ products });
      return;
    }

    // For admins, return products they created
    const products = await prisma.product.findMany({
      where: { userId: req.userId },
      // Removed orderBy to prevent MongoDB memory limit errors with large images
    });

    res.json({ products });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Create product
export const createProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, description, image, category, costPrice, sellPrice, quantity } = req.body;

    if (!name || sellPrice === undefined) {
      res.status(400).json({ error: 'Name and sell price are required' });
      return;
    }

    const product = await prisma.product.create({
      data: {
        name,
        description: description || null,
        image: image || null,
        category: category || null,
        costPrice: parseFloat(costPrice) || 0,
        sellPrice: parseFloat(sellPrice),
        price: parseFloat(sellPrice), // Keep for backward compatibility
        quantity: parseInt(quantity) || 0,
        userId: req.userId!,
      },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.status(201).json({ message: 'Product created successfully', product });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'added',
        entityType: 'Product',
        entityName: product.name,
        details: `(Qty: ${product.quantity}, Price: $${product.sellPrice})`,
        visibility: (req.userRole === 'ADMIN' || req.userRole === 'SUPER_ADMIN') ? 'ALL' : 'ADMIN',
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Update product
export const updateProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, description, image, category, costPrice, sellPrice, quantity } = req.body;

    // If admin, they can update any product. If customer, only their own.
    const where: Prisma.ProductWhereInput = { id };
    if (req.userRole === 'CUSTOMER') {
      where.userId = req.userId;
    }

    const existingProduct = await prisma.product.findFirst({
      where,
    });

    if (!existingProduct) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        name: name || existingProduct.name,
        description: description !== undefined ? description : existingProduct.description,
        image: image !== undefined ? image : existingProduct.image,
        category: category !== undefined ? category : existingProduct.category,
        costPrice: costPrice !== undefined ? parseFloat(costPrice) : existingProduct.costPrice,
        sellPrice: sellPrice !== undefined ? parseFloat(sellPrice) : existingProduct.sellPrice,
        price: sellPrice !== undefined ? parseFloat(sellPrice) : existingProduct.price,
        quantity: quantity !== undefined ? parseInt(quantity) : existingProduct.quantity,
      },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Product updated successfully', product });

    // Log notification
    if (user) {
      const changes = [];
      if (name && name !== existingProduct.name) changes.push(`name`);
      if (quantity !== undefined && parseInt(quantity) !== existingProduct.quantity) changes.push(`quantity: ${quantity}`);
      if (sellPrice !== undefined && parseFloat(sellPrice) !== existingProduct.sellPrice) changes.push(`price: $${sellPrice}`);
      
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'edited',
        entityType: 'Product',
        entityName: product.name,
        details: changes.length > 0 ? `(Changed: ${changes.join(', ')})` : null,
        visibility: (req.userRole === 'ADMIN' || req.userRole === 'SUPER_ADMIN') && 
                   (changes.some(c => c.includes('quantity') || c.includes('price'))) ? 'ALL' : 'ADMIN',
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Delete product
export const deleteProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    // If admin, they can delete any product. If customer, only their own.
    const where: Prisma.ProductWhereInput = { id };
    if (req.userRole === 'CUSTOMER') {
      where.userId = req.userId;
    }

    const existingProduct = await prisma.product.findFirst({
      where,
    });

    if (!existingProduct) {
      res.status(404).json({ error: 'Product not found or access denied' });
      return;
    }

    await prisma.product.delete({
      where: { id },
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Product deleted successfully' });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'deleted',
        entityType: 'Product',
        entityName: existingProduct.name,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get all products for admin (from all customers)
export const getAllProductsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const products = await prisma.product.findMany({
      include: {
        user: {
          select: {
            name: true,
            email: true,
            profilePicture: true,
          }
        },
        customerProducts: {
          where: { status: 'Success' },
          select: { quantity: true }
        }
      },
      // Removed orderBy to prevent MongoDB memory limit errors with large images
    });

    // Add sold quantity and available stock to each product
    const productsWithStock = products.map(product => {
      const soldQuantity = product.customerProducts.reduce((sum, cp) => sum + cp.quantity, 0);
      const { customerProducts, ...productData } = product;
      return {
        ...productData,
        soldQuantity,
        availableStock: product.quantity - soldQuantity,
      };
    });

    res.json({ products: productsWithStock });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get available admin products for customers
export const getAvailableProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    // Get all products created by admins
    const products = await prisma.product.findMany({
      where: {
        user: {
          role: { in: ['ADMIN', 'SUPER_ADMIN'] }
        }
      },
      include: {
        customerProducts: {
          select: { quantity: true }
        },
        user: {
          select: { name: true, email: true }
        }
      },
      // Removed orderBy to prevent MongoDB memory limit errors with large images
    });

    // Calculate remaining quantity for each product
    // Show only sellPrice to customers, hide costPrice
    const availableProducts = products.map(p => {
      const allocatedQuantity = p.customerProducts.reduce((sum, cp) => sum + cp.quantity, 0);
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        image: p.image,
        category: p.category,
        price: p.sellPrice || p.price, // Show sell price only
        totalQuantity: p.quantity,
        availableQuantity: p.quantity - allocatedQuantity,
        adminName: p.user.name,
      };
    });

    res.json({ products: availableProducts });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Select or update quantity of an admin product (Customer only)
export const selectProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { productId, quantity } = req.body;

    if (!productId || quantity === undefined || quantity <= 0) {
      res.status(400).json({ error: 'Product ID and valid quantity are required' });
      return;
    }

    // 1. Check if product exists and is an admin product
    const product = await prisma.product.findFirst({
      where: {
        id: productId,
        user: {
          role: { in: ['ADMIN', 'SUPER_ADMIN'] }
        }
      },
      include: {
        customerProducts: true
      }
    });

    if (!product) {
      res.status(404).json({ error: 'Admin product not found' });
      return;
    }

    // 2. Calculate available quantity (excluding current user's previous selection if any)
    const otherAllocations = product.customerProducts
      .filter(cp => cp.userId !== req.userId)
      .reduce((sum, cp) => sum + cp.quantity, 0);
    
    const available = product.quantity - otherAllocations;

    if (quantity > available) {
      res.status(400).json({ error: `Only ${available} units available` });
      return;
    }

    // 3. Create new selection
    const selection = await prisma.customerProduct.create({
      data: {
        productId,
        userId: req.userId!,
        quantity
      }
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });

    res.json({ message: 'Product selected successfully', selection });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'added',
        entityType: 'Product',
        entityName: product.name,
        details: `(Qty: ${quantity}, Price: $${product.sellPrice || product.price})`,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Remove customer product selection
export const removeCustomerProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params; // This is the CustomerProduct ID

    const selection = await prisma.customerProduct.findFirst({
      where: { id, userId: req.userId }
    });

    if (!selection) {
      res.status(404).json({ error: 'Selection not found' });
      return;
    }

    await prisma.customerProduct.delete({
      where: { id }
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    const product = await prisma.product.findUnique({ where: { id: selection.productId } });

    res.json({ message: 'Product removed from your list' });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'deleted',
        entityType: 'Product',
        entityName: product?.name || 'Unknown Product',
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Update a customer product selection (Customer only)
export const updateCustomerProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { quantity, status } = req.body;

    const selection = await prisma.customerProduct.findFirst({
      where: { id, userId: req.userId }
    });

    if (!selection) {
      res.status(404).json({ error: 'Selection not found' });
      return;
    }

    // If quantity is being updated, check availability
    if (quantity !== undefined && quantity !== selection.quantity) {
      const product = await prisma.product.findUnique({
        where: { id: selection.productId },
        include: { customerProducts: true }
      });

      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      const otherAllocations = product.customerProducts
        .filter(cp => cp.id !== id)
        .reduce((sum, cp) => sum + cp.quantity, 0);
      
      const available = product.quantity - otherAllocations;

      if (quantity > available) {
        res.status(400).json({ error: `Only ${available} units available total` });
        return;
      }
    }

    const updatedSelection = await prisma.customerProduct.update({
      where: { id },
      data: {
        quantity: quantity !== undefined ? quantity : selection.quantity,
        status: status !== undefined ? status : selection.status
      }
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    const product = await prisma.product.findUnique({ where: { id: selection.productId } });

    res.json({ message: 'Product updated successfully', selection: updatedSelection });

    // Log notification
    if (user) {
      const changes = [];
      if (quantity !== undefined && quantity !== selection.quantity) changes.push(`quantity: ${quantity}`);
      if (status !== undefined && status !== selection.status) changes.push(`status: ${status}`);

      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'edited',
        entityType: 'Product',
        entityName: product?.name || 'Unknown Product',
        details: changes.length > 0 ? `(Changed: ${changes.join(', ')})` : null,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Update status of a customer product selection (Customer only)
export const updateCustomerProductStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      res.status(400).json({ error: 'Status is required' });
      return;
    }

    const selection = await prisma.customerProduct.findFirst({
      where: { id, userId: req.userId }
    });

    if (!selection) {
      res.status(404).json({ error: 'Selection not found' });
      return;
    }

    const updatedSelection = await prisma.customerProduct.update({
      where: { id },
      data: { status }
    });

    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    const product = await prisma.product.findUnique({ where: { id: selection.productId } });

    res.json({ message: 'Status updated successfully', selection: updatedSelection });

    // Log notification
    if (user) {
      await createNotification({
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: user.role,
        actorAvatar: user.profilePicture,
        action: 'confirmed',
        entityType: 'Product',
        entityName: product?.name || 'Unknown Product',
        details: `(Status: ${status})`,
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};


