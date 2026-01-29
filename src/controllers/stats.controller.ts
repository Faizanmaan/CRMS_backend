import { Response } from 'express';
import prisma from '../config/prisma';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth.middleware';

export const getDashboardStats = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 6;
    const skip = (page - 1) * limit;

    const startDate = req.query.startDate ? new Date(req.query.startDate as string) : null;
    const endDate = req.query.endDate ? new Date(req.query.endDate as string) : null;
    const onlySales = req.query.onlySales === 'true';

    const dateFilter: { createdAt?: { gte?: Date; lte?: Date } } = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) dateFilter.createdAt.gte = startDate;
      if (endDate) dateFilter.createdAt.lte = endDate;
    }

    // Fetch total count for pagination
    const totalCount = await prisma.customerProduct.count({
      where: dateFilter
    });

    // Fetch recent successful customer product selections with pagination
    const recentSelections = await prisma.customerProduct.findMany({
      skip,
      take: limit,
      where: {
        ...dateFilter,
        status: 'Success'
      },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            name: true,
            email: true,
            profilePicture: true,
            country: true,
          }
        },
        product: {
          select: {
            name: true,
            price: true,
            sellPrice: true,
          }
        }
      }
    });

    // Fetch best-selling products (Success status only)
    const bestSellingData = await prisma.customerProduct.groupBy({
      by: ['productId'],
      where: { 
        status: 'Success',
        ...dateFilter
      },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 4,
    });

    const bestSellingProducts = await Promise.all(
      bestSellingData.map(async (item) => {
        const product = await prisma.product.findUnique({
          where: { id: item.productId },
          select: {
            name: true,
            category: true,
            price: true,
            sellPrice: true,
            image: true,
            quantity: true,
          }
        });
        
        // Get total sold quantity for this product (all successful sales)
        const totalSoldData = await prisma.customerProduct.aggregate({
          where: { 
            productId: item.productId,
            status: 'Success'
          },
          _sum: { quantity: true }
        });
        
        const totalStock = product?.quantity || 0;
        const totalSold = totalSoldData._sum.quantity || 0;
        const availableStock = totalStock - totalSold;
        
        return {
          name: product?.name || 'Unknown Product',
          brand: product?.category || 'General',
          price: `$${(product?.sellPrice || product?.price || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
          image: product?.image || '',
          totalSold: item._sum.quantity || 0,
          stockQuantity: totalStock,
          availableStock: availableStock,
          status: availableStock > 0 ? 'Available' : 'Out of Stock',
        };
      })
    );

    // Format new customers data for the dashboard (Sales History)
    const newCustomers = recentSelections.map(selection => ({
      date: new Date(selection.createdAt).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
      name: selection.user.name || selection.user.email,
      country: selection.user.country || 'United States',
      avatar: selection.user.profilePicture || `https://ui-avatars.com/api/?name=${encodeURIComponent(selection.user.name || selection.user.email)}&background=random`,
      status: selection.status,
      total: `$${(selection.quantity * (selection.product.sellPrice || selection.product.price)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    }));

    // Fetch settings for the target
    const settings = await prisma.settings.findFirst();
    const target = settings?.monthlySellTarget || 3000;

    // Calculate current month's successful orders
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const currentMonthOrdersData = await prisma.customerProduct.aggregate({
      where: {
        status: 'Success',
        ...(startDate || endDate ? dateFilter : {
          createdAt: {
            gte: startOfMonth
          }
        })
      },
      _sum: {
        quantity: true
      }
    });

    const currentMonthQuantity = currentMonthOrdersData._sum.quantity || 0;

    // Calculate total profit from all successful sales
    const allSuccessfulSales = await prisma.customerProduct.findMany({
      where: { 
        status: 'Success',
        ...dateFilter
      },
      include: {
        product: {
          select: {
            costPrice: true,
            sellPrice: true,
            price: true,
          }
        }
      }
    });

    let totalProfitValue = 0;
    let totalExpensesValue = 0;
    
    allSuccessfulSales.forEach(sale => {
      const sellPrice = sale.product.sellPrice || sale.product.price || 0;
      const costPrice = sale.product.costPrice || 0;
      totalProfitValue += (sellPrice - costPrice) * sale.quantity;
      totalExpensesValue += costPrice * sale.quantity;
    });

    // Calculate daily profit and expenses for the last 7 days for the chart
    const profitHistory = [];
    const expensesHistory = [];
    
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      
      const nextDate = new Date(date);
      nextDate.setDate(nextDate.getDate() + 1);

      const dailySales = allSuccessfulSales.filter(sale => {
        const saleDate = new Date(sale.createdAt);
        return saleDate >= date && saleDate < nextDate;
      });

      let dailyProfitValue = 0;
      let dailyExpensesValue = 0;
      
      dailySales.forEach(sale => {
        const sellPrice = sale.product.sellPrice || sale.product.price || 0;
        const costPrice = sale.product.costPrice || 0;
        dailyProfitValue += (sellPrice - costPrice) * sale.quantity;
        dailyExpensesValue += costPrice * sale.quantity;
      });

      const dateStr = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      
      profitHistory.push({
        date: dateStr,
        profit: dailyProfitValue
      });
      
      expensesHistory.push({
        date: dateStr,
        expenses: dailyExpensesValue
      });
    }

    // Calculate New Customers metrics (User registrations with role CUSTOMER)
    const now = new Date();
    const firstDayCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const firstDayPreviousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDayPreviousMonth = new Date(now.getFullYear(), now.getMonth(), 0);

    const currentMonthNewCustomers = await prisma.user.count({
      where: {
        role: 'CUSTOMER',
        createdAt: { gte: firstDayCurrentMonth }
      }
    });

    const previousMonthNewCustomers = await prisma.user.count({
      where: {
        role: 'CUSTOMER',
        createdAt: {
          gte: firstDayPreviousMonth,
          lte: lastDayPreviousMonth
        }
      }
    });

    let newCustomersGrowth = 0;
    if (previousMonthNewCustomers > 0) {
      newCustomersGrowth = Math.round(((currentMonthNewCustomers - previousMonthNewCustomers) / previousMonthNewCustomers) * 100);
    } else if (currentMonthNewCustomers > 0) {
      newCustomersGrowth = 100;
    }

    // Calculate daily new customers for the last 7 days for the chart
    const newCustomersHistory = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      
      const nextDate = new Date(date);
      nextDate.setDate(nextDate.getDate() + 1);

      const dailyCount = await prisma.user.count({
        where: {
          role: 'CUSTOMER',
          createdAt: {
            gte: date,
            lt: nextDate
          }
        }
      });

      newCustomersHistory.push({
        date: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
        count: dailyCount
      });
    }

    // Calculate Monthly Income metrics (Sell Price of sold products)
    const currentMonthIncomeData = await prisma.customerProduct.findMany({
      where: {
        status: 'Success',
        createdAt: { gte: firstDayCurrentMonth }
      },
      include: {
        product: {
          select: { sellPrice: true, price: true }
        }
      }
    });

    let currentMonthIncome = 0;
    currentMonthIncomeData.forEach(sale => {
      const price = sale.product.sellPrice || sale.product.price || 0;
      currentMonthIncome += price * sale.quantity;
    });

    const previousMonthIncomeData = await prisma.customerProduct.findMany({
      where: {
        status: 'Success',
        createdAt: {
          gte: firstDayPreviousMonth,
          lte: lastDayPreviousMonth
        }
      },
      include: {
        product: {
          select: { sellPrice: true, price: true }
        }
      }
    });

    let previousMonthIncome = 0;
    previousMonthIncomeData.forEach(sale => {
      const price = sale.product.sellPrice || sale.product.price || 0;
      previousMonthIncome += price * sale.quantity;
    });

    let monthlyIncomeGrowth = 0;
    if (previousMonthIncome > 0) {
      monthlyIncomeGrowth = Math.round(((currentMonthIncome - previousMonthIncome) / previousMonthIncome) * 100);
    } else if (currentMonthIncome > 0) {
      monthlyIncomeGrowth = 100;
    }

    // Calculate monthly income for the last 3 months for the chart
    const monthlyIncomeHistory = [];
    for (let i = 2; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0);

      const monthlySales = await prisma.customerProduct.findMany({
        where: {
          status: 'Success',
          createdAt: {
            gte: firstDay,
            lte: lastDay
          }
        },
        include: {
          product: {
            select: { sellPrice: true, price: true }
          }
        }
      });

      let monthlyIncome = 0;
      monthlySales.forEach(sale => {
        const price = sale.product.sellPrice || sale.product.price || 0;
        monthlyIncome += price * sale.quantity;
      });

      monthlyIncomeHistory.push({
        month: firstDay.toLocaleDateString('en-GB', { month: 'short' }),
        income: monthlyIncome
      });
    }

    // Calculate City Order Statistics (Successful orders grouped by user city)
    const cityOrdersData = await prisma.customerProduct.findMany({
      where: { status: 'Success' },
      include: {
        user: {
          select: { city: true }
        }
      }
    });

    const cityStatsMap: Record<string, { orders: number; latestDate: Date }> = {};
    cityOrdersData.forEach(sale => {
      const city = sale.user.city || 'Unknown';
      if (!cityStatsMap[city]) {
        cityStatsMap[city] = { orders: 0, latestDate: sale.createdAt };
      }
      cityStatsMap[city].orders += sale.quantity;
      if (sale.createdAt > cityStatsMap[city].latestDate) {
        cityStatsMap[city].latestDate = sale.createdAt;
      }
    });

    const cityOrderStats = Object.entries(cityStatsMap).map(([city, data]) => ({
      city,
      orders: data.orders,
      date: data.latestDate.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      })
    }));

    // Calculate Sales Statistics for the last 7 days
    const salesHistory = [];
    let totalRevenueValue = 0;
    let totalSalesCount = 0;
    let totalViewsCount = 0;

    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0);
      const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59);

      const dailyOrders = await prisma.customerProduct.findMany({
        where: {
          status: 'Success',
          createdAt: {
            gte: startOfDay,
            lte: endOfDay
          }
        },
        include: {
          product: {
            select: { sellPrice: true, price: true }
          }
        }
      });

      let dailyRevenue = 0;
      let dailySales = 0;
      dailyOrders.forEach(order => {
        const price = order.product.sellPrice || order.product.price || 0;
        dailyRevenue += price * order.quantity;
        dailySales += order.quantity;
      });

      // Mock views data (e.g., sales * 1.8 + random factor)
      const dailyViews = Math.round(dailySales * 1.8 + Math.random() * 50);

      totalRevenueValue += dailyRevenue;
      totalSalesCount += dailySales;
      totalViewsCount += dailyViews;

      salesHistory.push({
        date: startOfDay.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        revenue: dailyRevenue,
        sales: dailySales,
        views: dailyViews
      });
    }

    const salesStatistic = {
      totalRevenue: `$ ${totalRevenueValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      totalSales: totalSalesCount.toLocaleString(),
      totalViews: totalViewsCount.toLocaleString(),
      history: salesHistory
    };

    // Calculate Country Sales Statistics

    // Calculate Country Sales Statistics
    const countryOrdersData = await prisma.customerProduct.findMany({
      where: { 
        status: 'Success',
        ...dateFilter
      },
      include: {
        user: {
          select: { country: true }
        }
      }
    });

    const countryStatsMap: Record<string, { orders: number; latestDate: Date }> = {};
    countryOrdersData.forEach(sale => {
      const country = sale.user.country || 'Unknown';
      if (!countryStatsMap[country]) {
        countryStatsMap[country] = { orders: 0, latestDate: sale.createdAt };
      }
      countryStatsMap[country].orders += sale.quantity;
      if (sale.createdAt > countryStatsMap[country].latestDate) {
        countryStatsMap[country].latestDate = sale.createdAt;
      }
    });

    // Country Flag and Coordinate Mapping
    const countryInfo: Record<string, { flag: string; coordinates: [number, number]; color: string }> = {
      'United States': { flag: '🇺🇸', coordinates: [-95.7129, 37.0902], color: '#3b82f6' },
      'USA': { flag: '🇺🇸', coordinates: [-95.7129, 37.0902], color: '#3b82f6' },
      'Brazil': { flag: '🇧🇷', coordinates: [-51.9253, -14.2350], color: '#22c55e' },
      'France': { flag: '🇫🇷', coordinates: [2.2137, 46.2276], color: '#eab308' },
      'Canada': { flag: '🇨🇦', coordinates: [-106.3468, 56.1304], color: '#ef4444' },
      'United Kingdom': { flag: '🇬🇧', coordinates: [-3.4360, 55.3781], color: '#6366f1' },
      'Germany': { flag: '🇩🇪', coordinates: [10.4515, 51.1657], color: '#f97316' },
      'India': { flag: '🇮🇳', coordinates: [78.9629, 20.5937], color: '#f59e0b' },
      'China': { flag: '🇨🇳', coordinates: [104.1954, 35.8617], color: '#dc2626' },
      'Australia': { flag: '🇦🇺', coordinates: [133.7751, -25.2744], color: '#2563eb' },
    };

    const countryOrderStats = Object.entries(countryStatsMap).map(([country, data]) => {
      const info = countryInfo[country] || { flag: '🏳️', coordinates: [0, 0], color: '#94a3b8' };
      return {
        country,
        orders: data.orders,
        flag: info.flag,
        coordinates: info.coordinates,
        color: info.color,
        change: '+5.6%', // Mock growth for now
        isPositive: true
      };
    }).sort((a, b) => b.orders - a.orders);

    const totalOrdersCount = countryOrderStats.reduce((sum, item) => sum + item.orders, 0);

    // Calculate growth for total orders
    let totalOrdersGrowth = 0;
    const rangeType = req.query.rangeType as string || '7days';

    if (rangeType !== 'allTime' && startDate && endDate) {
      let prevStartDate: Date;
      let prevEndDate: Date;

      if (rangeType === 'thisMonth') {
        // Compare current month-to-date with previous month-to-same-date
        prevStartDate = new Date(startDate);
        prevStartDate.setMonth(prevStartDate.getMonth() - 1);
        
        prevEndDate = new Date(endDate);
        prevEndDate.setMonth(prevEndDate.getMonth() - 1);
      } else {
        // For 7days and 30days, just subtract the duration
        const duration = endDate.getTime() - startDate.getTime();
        prevStartDate = new Date(startDate.getTime() - duration);
        prevEndDate = new Date(startDate.getTime());
      }

      const prevOrdersCount = await prisma.customerProduct.aggregate({
        where: {
          status: 'Success',
          createdAt: {
            gte: prevStartDate,
            lt: prevEndDate
          }
        },
        _sum: { quantity: true }
      });

      const prevCount = prevOrdersCount._sum.quantity || 0;
      if (prevCount > 0) {
        totalOrdersGrowth = Math.round(((totalOrdersCount - prevCount) / prevCount) * 1000) / 10;
      } else if (totalOrdersCount > 0) {
        totalOrdersGrowth = 100;
      }
    }

    // Calculate comparison history for Analytics page (Last 7 days vs Previous 7 days)
    const comparisonHistory = {
      labels: [] as string[],
      currentWeek: [] as number[],
      lastWeek: [] as number[],
      currentWeekTotalRevenue: 0,
      lastWeekTotalRevenue: 0,
      weeklyRevenueGrowth: 0
    };

    const fourteenDaysAgo = new Date();
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);
    fourteenDaysAgo.setHours(0, 0, 0, 0);

    const lastFortnightSales = await prisma.customerProduct.findMany({
      where: {
        status: 'Success',
        createdAt: { gte: fourteenDaysAgo }
      },
      include: {
        product: { select: { sellPrice: true, price: true } }
      }
    });

    for (let i = 6; i >= 0; i--) {
      const currentDate = new Date();
      currentDate.setDate(currentDate.getDate() - i);
      currentDate.setHours(0, 0, 0, 0);
      const currentNextDate = new Date(currentDate);
      currentNextDate.setDate(currentNextDate.getDate() + 1);

      const lastDate = new Date();
      lastDate.setDate(lastDate.getDate() - i - 7);
      lastDate.setHours(0, 0, 0, 0);
      const lastNextDate = new Date(lastDate);
      lastNextDate.setDate(lastNextDate.getDate() + 1);

      const currentDaySales = lastFortnightSales.filter(sale => {
        const saleDate = new Date(sale.createdAt);
        return saleDate >= currentDate && saleDate < currentNextDate;
      });

      const lastDaySales = lastFortnightSales.filter(sale => {
        const saleDate = new Date(sale.createdAt);
        return saleDate >= lastDate && saleDate < lastNextDate;
      });

      let currentDayRevenue = 0;
      currentDaySales.forEach(sale => {
        currentDayRevenue += (sale.product.sellPrice || sale.product.price || 0) * sale.quantity;
      });

      let lastDayRevenue = 0;
      lastDaySales.forEach(sale => {
        lastDayRevenue += (sale.product.sellPrice || sale.product.price || 0) * sale.quantity;
      });

      comparisonHistory.labels.push(currentDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
      comparisonHistory.currentWeek.push(currentDayRevenue);
      comparisonHistory.lastWeek.push(lastDayRevenue);
      comparisonHistory.currentWeekTotalRevenue += currentDayRevenue;
      comparisonHistory.lastWeekTotalRevenue += lastDayRevenue;
    }

    if (comparisonHistory.lastWeekTotalRevenue > 0) {
      comparisonHistory.weeklyRevenueGrowth = Math.round(((comparisonHistory.currentWeekTotalRevenue - comparisonHistory.lastWeekTotalRevenue) / comparisonHistory.lastWeekTotalRevenue) * 1000) / 10;
    } else if (comparisonHistory.currentWeekTotalRevenue > 0) {
      comparisonHistory.weeklyRevenueGrowth = 100;
    }

    // Calculate real visitor stats from database
    const startOfCurrentMonth = new Date();
    startOfCurrentMonth.setDate(1);
    startOfCurrentMonth.setHours(0, 0, 0, 0);

    const startOfPreviousMonth = new Date(startOfCurrentMonth);
    startOfPreviousMonth.setMonth(startOfPreviousMonth.getMonth() - 1);

    const currentMonthVisitors = await prisma.visitor.aggregate({
      where: { date: { gte: startOfCurrentMonth } },
      _sum: { count: true }
    });

    const previousMonthVisitors = await prisma.visitor.aggregate({
      where: {
        date: {
          gte: startOfPreviousMonth,
          lt: startOfCurrentMonth
        }
      },
      _sum: { count: true }
    });

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const visitorHistoryData = await prisma.visitor.findMany({
      where: { date: { gte: sevenDaysAgo } },
      orderBy: { date: 'asc' }
    });

    const visitorStats = {
      currentMonthCount: currentMonthVisitors._sum.count || 0,
      previousMonthCount: previousMonthVisitors._sum.count || 0,
      history: visitorHistoryData.map(v => ({
        date: v.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        count: v.count
      }))
    };

    const purchaseSourcesData = await prisma.purchaseSource.findMany();
    const totalPurchaseCount = purchaseSourcesData.reduce((sum, s) => sum + s.count, 0);
    const purchaseSources = purchaseSourcesData.map(s => ({
      source: s.source,
      count: s.count,
      percentage: totalPurchaseCount > 0 ? Math.round((s.count / totalPurchaseCount) * 100) : 0
    }));

    // Fetch total count for pagination (Successful orders only)
    const successfulOrdersCount = await prisma.customerProduct.count({
      where: {
        ...dateFilter,
        status: 'Success'
      }
    });

    if (onlySales) {
      res.json({
        pagination: {
          totalCount: successfulOrdersCount,
          totalPages: Math.ceil(successfulOrdersCount / limit),
          currentPage: page,
          limit
        },
        stats: {
          newCustomers,
          newCustomersCount: successfulOrdersCount.toString(),
        }
      });
      return;
    }

    res.json({
      bestSellingProducts,
      pagination: {
        totalCount: successfulOrdersCount,
        totalPages: Math.ceil(successfulOrdersCount / limit),
        currentPage: page,
        limit
      },
      stats: {
        newCustomers,
        totalProfit: `$ ${totalProfitValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        totalProfitValue,
        profitHistory,
        totalExpenses: `$ ${totalExpensesValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        totalExpensesValue,
        expensesHistory,
        newCustomersStats: {
          current: currentMonthNewCustomers,
          growth: newCustomersGrowth,
          history: newCustomersHistory
        },
        monthlyIncomeStats: {
          current: currentMonthIncome,
          growth: monthlyIncomeGrowth,
          history: monthlyIncomeHistory
        },
        cityOrderStats,
        countryOrderStats,
        totalOrdersCount,
        totalOrdersGrowth,
        salesStatistic,
        comparisonHistory,
        visitorStats,
        purchaseSources,
        newCustomersCount: successfulOrdersCount.toString(),
        targetOrders: {
          current: currentMonthQuantity,
          target: target,
          percentage: Math.min(Math.round((currentMonthQuantity / target) * 100), 100)
        },
        hourlySales: await (async () => {
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
          sevenDaysAgo.setHours(0, 0, 0, 0);

          const sales = await prisma.customerProduct.findMany({
            where: {
              status: 'Success',
              createdAt: { gte: sevenDaysAgo }
            },
            select: {
              createdAt: true,
              quantity: true
            }
          });

          const hourlyData: Record<string, Record<number, number>> = {};
          
          // Initialize hourlyData for the last 7 days
          for (let i = 0; i < 7; i++) {
            const date = new Date(sevenDaysAgo);
            date.setDate(date.getDate() + i);
            const dateStr = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
            hourlyData[dateStr] = {};
            for (let h = 0; h < 24; h++) {
              hourlyData[dateStr][h] = 0;
            }
          }

          // Aggregate sales into hourlyData
          sales.forEach(sale => {
            const dateStr = new Date(sale.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
            const hour = new Date(sale.createdAt).getHours();
            if (hourlyData[dateStr]) {
              hourlyData[dateStr][hour] += sale.quantity;
            }
          });

          return hourlyData;
        })()
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getDeviceStats = async (req: AuthRequest, res: Response) => {
    try {
        const stats = await prisma.deviceStats.findMany();
        res.json(stats);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching device stats', error });
    }
};
